const $ = id => document.getElementById(id);
let available = false;
let busy = false;

function setBusy(next) {
  busy = next;
  $('ai-generate').disabled = !available || busy;
  $('ai-repair').disabled = !available || busy;
}
async function api(path, options = {}) {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'AI service error (' + response.status + ')');
  return result;
}
function showSession(info) {
  available = !!info.available && !!info.authenticated;
  $('chatgpt-login').hidden = !info.ssoConfigured || info.authenticated;
  $('ai-logout').hidden = !info.authenticated || !info.ssoConfigured;
  $('ai-connection').textContent = info.authenticated
    ? (info.email ? 'Connected: ' + info.email : 'AI ready')
    : info.ssoConfigured ? 'Sign in to generate shaders' : info.available ? 'AI service ready' : 'AI backend not configured';
  // With API-key mode, an anonymous browser session may be authorized by server policy.
  if (!info.ssoConfigured && info.available) available = true;
  const models = Array.isArray(info.models) ? info.models : [];
  const select = $('ai-model');
  select.replaceChildren(...models.map(model => {
    const option = document.createElement('option');
    option.value = model;
    option.textContent = model;
    return option;
  }));
  setBusy(false);
}
export function initAI({ getSource, applySource, getErrors }) {
  api('/api/ai/session').then(showSession).catch(() => {
    available = false;
    $('ai-connection').textContent = 'AI unavailable (static mode)';
    setBusy(false);
  });
  const generate = async repair => {
    if (!available || busy) return;
    const prompt = $('ai-prompt').value.trim();
    const previous = getSource();
    if (!repair && !prompt) { $('ai-status').textContent = 'Describe your shader first.'; return; }
    if (repair && !getErrors().trim()) { $('ai-status').textContent = 'No compiler errors to repair.'; return; }
    $('ai-status').textContent = repair ? 'Repairing…' : 'Generating…';
    setBusy(true);
    try {
      const result = await api('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt, source: repair ? previous : '', errors: repair ? getErrors() : '',
          model: $('ai-model').value
        })
      });
      if (typeof result.shader !== 'string' || !result.shader.trim()) throw Error('Empty shader returned');
      if (getSource() !== previous && !confirm('The shader changed during generation. Replace it?')) {
        $('ai-status').textContent = 'Kept your edits.';
        return;
      }
      applySource(result.shader);
      $('ai-status').textContent = 'Shader applied. Check the compiler diagnostics.';
    } catch (error) {
      $('ai-status').textContent = error.message;
    } finally { setBusy(false); }
  };
  $('ai-generate').onclick = () => generate(false);
  $('ai-repair').onclick = () => generate(true);
  $('ai-logout').onclick = async () => {
    try { await api('/auth/logout', { method:'POST' }); location.reload(); }
    catch (error) { $('ai-status').textContent = error.message; }
  };
}
