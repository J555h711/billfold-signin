// The page Billfold shows when Claude asks to connect. It holds no personal data.
// The key below is Supabase's public one: it only identifies the project, and opens nothing without a sign-in.
const db = supabase.createClient("https://udxencazadbqyzulnwby.supabase.co", "sb_publishable_V_UTZEmzud7QtABirDzYwg_4YS_gxLN",
  { auth: { storage: sessionStorage, detectSessionInUrl: false } });
const CLAUDE = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
const request = new URLSearchParams(location.search).get("authorization_id");
const $ = (id) => document.getElementById(id);

function show(part, text = "") {
  $("signin").hidden = part !== "signin";
  $("newpass").hidden = part !== "newpass";
  $("consent").hidden = part !== "consent";
  $("message").textContent = text;
}
// Only ever leave this page for Claude.
function goBack(url) {
  const to = new URL(url);
  if (!CLAUDE.includes(to.origin + to.pathname)) return show("", "This request didn’t come from Claude, so nothing was shared.");
  show("", "Going back to Claude…");
  location.replace(to.href);
}

// A password reset email brings the person back here with a one-time key after the "#".
const link = new URLSearchParams(location.hash.slice(1));
if (location.hash) history.replaceState(null, "", location.pathname + location.search);

async function start() {
  if (link.get("error")) return show("signin", "That reset link has expired. Tap Forgot password? for a new one.");
  if (link.get("type") === "recovery") {
    const { data, error } = await db.auth.setSession({ access_token: link.get("access_token"), refresh_token: link.get("refresh_token") });
    if (error) return show("signin", "That reset link has expired. Tap Forgot password? for a new one.");
    $("newemail").value = data.user.email;
    return show("newpass", "Choose a new password, at least 12 characters.");
  }
  if (!request) return show("signin", "To connect, start from Claude: Settings, then Connectors. Forgot your password? Reset it here.");
  const { data: { user } } = await db.auth.getUser();
  if (!user) return show("signin", "Sign in to continue.");
  const { data, error } = await db.auth.oauth.getAuthorizationDetails(request);
  if (error) return show("", "This request has expired. Start again from Claude.");
  if (!data.authorization_id) return goBack(data.redirect_url); // already allowed before
  if (!CLAUDE.includes(data.redirect_uri)) return show("", "This request didn’t come from Claude, so nothing was shared.");
  $("app").textContent = data.client.name;
  $("who").textContent = user.email;
  $("where").textContent = new URL(data.redirect_uri).host;
  show("consent");
}

$("signin").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.submitter ?? $("signin").querySelector("button");
  button.disabled = true;
  const { error } = await db.auth.signInWithPassword({ email: $("email").value, password: $("password").value });
  $("password").value = "";
  button.disabled = false;
  if (!error && !request) { sessionStorage.clear(); return show("", "Your password works. Now start from Claude: Settings, then Connectors."); }
  if (error) return show("signin", error.status === 400 ? "That email or password isn’t right." : "Couldn’t sign in. Try again.");
  start().catch(broken);
});

$("forgot").addEventListener("click", async () => {
  if (!$("email").reportValidity()) return;
  $("forgot").disabled = true;
  const { error } = await db.auth.resetPasswordForEmail($("email").value);
  $("forgot").disabled = false;
  show("signin", error ? "Couldn’t send the email. Wait a few minutes and try again." : "If that email has a Billfold login, a reset link is on its way.");
});

$("newpass").addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = $("password1").value;
  if (password !== $("password2").value) return show("newpass", "Those don’t match. Try again.");
  const { error } = await db.auth.updateUser({ password });
  if (error) return show("newpass", error.code === "same_password" ? "That’s already your password. You can use it to sign in." : "Couldn’t save it: " + error.message);
  $("newpass").reset();
  sessionStorage.clear();
  show("", "Password saved. Go back to Claude and connect Billfold again.");
});

async function answer(allow) {
  $("allow").disabled = $("deny").disabled = true;
  const reply = allow ? await db.auth.oauth.approveAuthorization(request, { skipBrowserRedirect: true })
                      : await db.auth.oauth.denyAuthorization(request, { skipBrowserRedirect: true });
  $("allow").disabled = $("deny").disabled = false;
  if (reply.error) return show("", "That didn’t work. Start again from Claude.");
  sessionStorage.clear(); // forget this sign-in; Claude gets its own
  goBack(reply.data.redirect_url);
}
$("allow").addEventListener("click", () => answer(true).catch(broken));
$("deny").addEventListener("click", () => answer(false).catch(broken));

const broken = () => show("", "Couldn’t reach Billfold. Check your connection and reload.");
start().catch(broken);
