function renderInlineBold(text) {
  const parts = String(text || "").split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <span key={idx}>{part}</span>;
  });
}

function splitReadableBlocks(rawText) {
  const text = String(rawText || "")
    .replace(/\r\n/g, "\n")
    // Break inline numbered items (e.g. "intro: 1. Foo 2. Bar") onto separate lines
    .replace(/:\s*(\d+\.\s+)/g, ":\n$1")
    .replace(/\s+(?=\d+\.\s+)/g, "\n")
    // Move trailing follow-up question after the last numbered item onto a new paragraph
    .replace(/(\))\s+([A-Z][^.?!\n]*\?)/g, "$1\n\n$2")
    .trim();

  if (!text) return [];

  const blocks = [];
  let listItems = [];

  const flushList = () => {
    if (listItems.length) {
      blocks.push({ type: "list", items: listItems });
      listItems = [];
    }
  };

  for (const rawLine of text.split(/\n+/)) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }
    const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
    const bulletMatch = line.match(/^[-•*]\s+(.*)$/);
    if (numMatch) {
      listItems.push({ marker: numMatch[1], text: numMatch[2] });
    } else if (bulletMatch) {
      listItems.push({ marker: "•", text: bulletMatch[1] });
    } else {
      flushList();
      blocks.push({ type: "paragraph", text: line });
    }
  }
  flushList();
  return blocks;
}

export default function RichText({ text }) {
  const blocks = splitReadableBlocks(text);
  if (!blocks.length) return null;

  return (
    <div className="rich-answer">
      {blocks.map((block, index) => {
        if (block.type === "list") {
          return (
            <ul key={index} className="rich-list">
              {block.items.map((item, idx) => (
                <li key={idx} className="rich-list-item">
                  <span className="rich-marker mono">{item.marker}</span>
                  <span>{renderInlineBold(item.text)}</span>
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={index} className="rich-para">
            {renderInlineBold(block.text)}
          </p>
        );
      })}
    </div>
  );
}
