import { supabase } from "./supabase.js";
import { say, busy } from "./ui.js";

const forms = document.querySelectorAll("form");
const choices = document.querySelectorAll(".choice");

function show(id) {
  forms.forEach((f) => (f.hidden = f.id !== id));
  choices.forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.show === id)));
}
choices.forEach((c) => c.addEventListener("click", () => show(c.dataset.show)));
if (location.hash === "#signup") show("signup-form");

const value = (id) => document.getElementById(id).value.trim();

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const username = value("login-username");
  const done = busy(form, "Logging in…");
  const { data, error } = await supabase
    .from("authdata")
    .select("*")
    .eq("username", username)
    .eq("password", value("login-password"));
  done();

  if (error) return say(form, "Couldn't reach the server. Check your connection and try again.", "error");
  if (!data?.length) return say(form, "That email or phone number and password don't match.", "error");

  localStorage.setItem("loggedInUser", username);
  location.href = "dashboard.html";
});

document.getElementById("signup-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const username = value("signup-username");
  const password = value("signup-password");
  if (!username || !password) return say(form, "Fill in both fields.", "error");

  const done = busy(form, "Creating account…");
  const { error } = await supabase.from("authdata").insert([{ username, password }]);
  done();

  if (error) {
    const text = error.code === "23505"
      ? "That account already exists. Log in instead."
      : "Couldn't create the account: " + error.message;
    return say(form, text, "error");
  }

  form.reset();
  show("login-form");
  document.getElementById("login-username").value = username;
  say(document.getElementById("login-form"), "Account created. Log in to continue.", "success");
  document.getElementById("login-password").focus();
});
