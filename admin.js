import { supabase } from "./supabase.js";
import { say, busy, el, safeUrl, groupByFolder, logout } from "./ui.js";

const form = document.getElementById("upload-form");
const list = document.getElementById("file-list");
const value = (id) => document.getElementById(id).value.trim();
const state = (text) => list.replaceChildren(el("p", { className: "state", textContent: text }));

document.getElementById("logout").addEventListener("click", logout);

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const note = { title: value("file-title"), link: value("file-link"), folder: value("file-folder") };
  if (!note.title || !note.link || !note.folder) return say(form, "Fill in all three fields.", "error");

  const done = busy(form, "Adding…");
  const { error } = await supabase.from("filelinks").insert([note]);
  done();
  if (error) return say(form, "Couldn't add the note: " + error.message, "error");

  // Keep the folder filled in, so several notes can be added in a row.
  document.getElementById("file-title").value = "";
  document.getElementById("file-link").value = "";
  document.getElementById("file-title").focus();
  say(form, "Note added.", "success");
  loadFiles();
});

async function deleteFile({ id, title }) {
  if (!confirm(`Delete “${title}”?`)) return;
  const { error } = await supabase.from("filelinks").delete().eq("id", id);
  if (error) alert("Couldn't delete the note: " + error.message);
  else loadFiles();
}

async function loadFiles() {
  const { data, error } = await supabase.from("filelinks").select("*").order("id", { ascending: false });
  if (error) return state("Couldn't load notes. Refresh the page to try again.");

  const groups = groupByFolder(data);
  document.getElementById("folders").replaceChildren(...[...groups.keys()].map((f) => el("option", { value: f })));
  if (!data.length) return state("No notes yet. Add the first one above.");

  list.replaceChildren(...[...groups].map(([folder, notes]) =>
    el("details", { className: "folder", open: true },
      el("summary", {},
        el("span", { textContent: folder }),
        el("small", { textContent: notes.length === 1 ? "1 note" : `${notes.length} notes` })),
      el("ul", {}, ...notes.map((note) =>
        el("li", { className: "row" },
          el("a", { href: safeUrl(note.link), target: "_blank", rel: "noopener noreferrer" },
            el("span", { textContent: note.title })),
          el("button", { type: "button", className: "btn danger", textContent: "Delete",
                         onclick: () => deleteFile(note) })))))
  ));
}

loadFiles();
