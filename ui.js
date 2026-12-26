export function say(form, text, type = "") {
  const el = form.querySelector(".message");
  el.textContent = text;
  el.className = "message " + type;
}

export function busy(form, label) {
  const button = form.querySelector('[type="submit"]');
  const original = button.textContent;
  button.textContent = label;
  button.disabled = true;
  say(form, "");
  return () => {
    button.textContent = original;
    button.disabled = false;
  };
}

// Builds elements with textContent, so note titles can never run as HTML.
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export const safeUrl = (url) => (/^https?:\/\//i.test(url) ? url : "#");

export function groupByFolder(files) {
  const groups = new Map();
  for (const file of files) {
    if (!groups.has(file.folder)) groups.set(file.folder, []);
    groups.get(file.folder).push(file);
  }
  return groups;
}

export function logout() {
  localStorage.removeItem("loggedInUser");
  location.href = "index.html";
}
