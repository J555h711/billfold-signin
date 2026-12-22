// The page Billfold shows when Claude asks to connect. It holds no personal data.
// The key below is Supabase's public one: it only identifies the project, and opens nothing without a sign-in.
const db = supabase.createClient("https://udxencazadbqyzulnwby.supabase.co", "sb_publishable_V_UTZEmzud7QtABirDzYwg_4YS_gxLN",
  { auth: { storage: sessionStorage, detectSessionInUrl: false } });
const CLAUDE = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
const request = new URLSearchParams(location.search).get("authorization_id");
const $ = (id) => document.getElementById(id);

function show(part, text = "") {
  $("signin").hidden = part !== "signin";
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

async function start() {
  if (!request) return show("", "Nothing to approve. To connect, start from Claude: Settings, then Connectors.");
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
  if (error) return show("signin", error.status === 400 ? "That email or password isn’t right." : "Couldn’t sign in. Try again.");
  start().catch(broken);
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
