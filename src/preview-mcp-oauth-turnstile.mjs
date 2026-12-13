function escapeAttribute(value) {
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char] ?? char);
}

function createNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function renderTurnstileWidget(siteKey, action) {
  const nonce = createNonce();
  const html = '<input id="cf-turnstile-response" type="hidden" name="cf-turnstile-response" value="">' +
    '<div class="cf-turnstile" data-sitekey="' + escapeAttribute(siteKey) +
    '" data-action="' + escapeAttribute(action) +
    '" data-response-field="false" data-callback="onMcpTurnstileSuccess" data-expired-callback="onMcpTurnstileExpired" data-error-callback="onMcpTurnstileError"></div>' +
    '<p id="turnstile-status" role="status" aria-live="polite"><small>Complete the security check to enable authorization.</small></p>' +
    '<button id="mcp-authorize-button" name="decision" value="approve" disabled>Authorize</button>' +
    '<button name="decision" value="deny" formnovalidate>Cancel</button>' +
    '<script nonce="' + nonce + '">' +
    'const responseField=document.getElementById("cf-turnstile-response");' +
    'const authorizeButton=document.getElementById("mcp-authorize-button");' +
    'const status=document.getElementById("turnstile-status");' +
    'const form=document.getElementById("mcp-oauth-authorization");' +
    'function clearTurnstile(){responseField.value="";authorizeButton.disabled=true;}' +
    'window.onMcpTurnstileSuccess=function(token){responseField.value=token;authorizeButton.disabled=false;status.textContent="Security check complete. You can authorize now.";};' +
    'window.onMcpTurnstileExpired=function(){clearTurnstile();status.textContent="Security check expired. Complete it again.";};' +
    'window.onMcpTurnstileError=function(){clearTurnstile();status.textContent="Security check could not load. Reload this page and try again.";};' +
    'form.addEventListener("submit",async function(event){event.preventDefault();if(form.dataset.submitting==="true")return;if(event.submitter&&event.submitter.value!=="deny"&&!responseField.value){status.textContent="Complete the security check before authorizing.";return;}form.dataset.submitting="true";status.textContent="Submitting authorization…";const data=new FormData(form);if(event.submitter&&event.submitter.name)data.set(event.submitter.name,event.submitter.value);else data.set("decision","approve");try{const response=await fetch(form.action,{method:"POST",body:data,headers:{Accept:"application/json"},credentials:"same-origin",redirect:"error"});if(!response.ok){const message=await response.text();status.textContent=message||"Authorization could not be completed. Reload this page and try again.";return;}const result=await response.json();if(typeof result.redirectTo!=="string"||!result.redirectTo)throw new Error("Missing authorization redirect.");window.location.assign(result.redirectTo);}catch(error){status.textContent="Authorization could not be completed. Reload this page and restart the security check.";form.dataset.submitting="false";}});' +
    '</script>';
  return { nonce, html };
}

export async function verifyTurnstile(token, request, secret, action, fetcher = fetch) {
  if (!token || token.length > 2048) return { ok: false, reason: "missing", errorCodes: [] };
  const params = new URLSearchParams({ secret, response: token });
  const remoteIp = request.headers.get("cf-connecting-ip");
  if (remoteIp) params.set("remoteip", remoteIp);
  try {
    const response = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params,
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return { ok: false, reason: "unavailable", errorCodes: [] };
    const result = await response.json();
    if (result.success !== true) {
      const errorCodes = Array.isArray(result["error-codes"])
        ? result["error-codes"].filter(code => typeof code === "string")
        : [];
      return {
        ok: false,
        reason: errorCodes.includes("timeout-or-duplicate") ? "expired" : "rejected",
        errorCodes
      };
    }
    if (result.action !== action || result.hostname !== new URL(request.url).hostname) {
      return { ok: false, reason: "rejected", errorCodes: [] };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
