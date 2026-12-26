import { supabase } from "./supabase.js";
import { el, safeUrl, groupByFolder, logout } from "./ui.js";

if (!localStorage.getItem("loggedInUser")) location.replace("index.html");

const list = document.getElementById("folder-list");
const search = document.getElementById("search");
let files = [];
let loaded = false;

document.getElementById("logout").addEventListener("click", logout);

document.getElementById("copy").addEventListener("click", async (e) => {
  const password = document.getElementById("pdf-password");
  try {
    await navigator.clipboard.writeText(password.textContent);
    e.target.textContent = "Copied";
  } catch {
    getSelection().selectAllChildren(password);
    e.target.textContent = "Selected";
  }
  setTimeout(() => (e.target.textContent = "Copy"), 2000);
});

const state = (text) => list.replaceChildren(el("p", { className: "state", textContent: text }));

function render() {
  if (!loaded) return;
  const term = search.value.trim().toLowerCase();
  const matches = files.filter((f) => `${f.title} ${f.folder}`.toLowerCase().includes(term));

  if (!files.length) return state("No notes yet. New ones will show up here.");
  if (!matches.length) return state(`No notes match “${search.value.trim()}”. Try a shorter word.`);

  list.replaceChildren(...[...groupByFolder(matches)].map(([folder, notes]) =>
    el("details", { className: "folder", open: true },
      el("summary", {},
        el("span", { textContent: folder }),
        el("small", { textContent: notes.length === 1 ? "1 note" : `${notes.length} notes` })),
      el("ul", {}, ...notes.map((note) =>
        el("li", {},
          el("a", { href: safeUrl(note.link), target: "_blank", rel: "noopener noreferrer" },
            el("span", { textContent: note.title }),
            el("b", { textContent: "Open" }))))))
  ));
}

search.addEventListener("input", render);

const { data, error } = await supabase.from("filelinks").select("*").order("id", { ascending: false });
if (error) {
  state("Couldn't load your notes. Check your connection and refresh the page.");
} else {
  files = data;
  loaded = true;
  render();
}
