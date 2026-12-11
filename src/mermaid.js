mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "neutral" });
for (const [index, code] of [...document.querySelectorAll("pre > code.language-mermaid")].entries()) {
  const diagram = document.createElement("div");
  diagram.className = "mermaid-diagram";
  code.parentElement.before(diagram);
  try {
    const { svg } = await mermaid.render(`mermaid-${index}`, code.textContent, diagram);
    diagram.innerHTML = svg;
    code.parentElement.remove();
  } catch {
    diagram.textContent = "This Mermaid diagram could not be rendered. Its source is shown below.";
    diagram.setAttribute("role", "alert");
  }
}
