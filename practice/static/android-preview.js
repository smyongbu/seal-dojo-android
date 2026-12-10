// Load the practice screen into the top document so browser annotations can target it.
const phone = document.querySelector("#phoneApp");
const screen = document.querySelector("#practiceScreen");
async function source(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("无法加载 " + path);
  return response.text();
}

try {
  const [html, base, mobile] = await Promise.all([
    source("./index.html"), source("./style.css"), source("./android-ui.css")
  ]);
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script").forEach(script => script.remove());
  screen.append(...doc.body.children);
  const style = document.createElement("style");
  style.textContent = `
    @scope (#phoneApp) {
      ${base.replace(":root{", ":scope{").replace("body{", ":scope{")
        .replaceAll("@media(max-width:", "@container practice (max-width:")}
      ${mobile.replaceAll(".android-ui", ":scope")}
    }
    #phoneApp { container: practice / inline-size; }
    #practiceScreen { height:100%; overflow:auto; scrollbar-width:none; }
    #phoneApp .phone-dialog-layer #presetDialog { position:relative; margin:auto auto 0; max-height:100%; }
  `;
  document.head.append(style);
  await import("./app.js");
  window.addEventListener("preview-action", ({detail}) => {
    if (phone.querySelector("dialog[open]")) return;
    if (detail === "home") phone.querySelector("#single").click();
    if (detail === "menu") {
      phone.querySelector("#sequence").click();
      phone.querySelector("#openPresets").click();
    }
  });
} catch (error) {
  screen.textContent = "预览加载失败，请刷新重试。" + error.message;
}
