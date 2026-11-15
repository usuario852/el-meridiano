import type { ReactNode } from 'react';

/**
 * Render mínimo y seguro del Markdown del Analista IA (sin HTML crudo): párrafos, viñetas,
 * encabezados y **negritas**. Las cifras en negrita se muestran en Geist Mono tabular.
 */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className={/\d/.test(part) ? 'tabular font-semibold' : 'font-semibold'}>
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

export function MarkdownAnswer({ markdown }: { markdown: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (!list.length) return;
    blocks.push(
      <ul key={`ul-${blocks.length}`} className="my-2 list-disc space-y-1 pl-5">
        {list.map((item, i) => (
          <li key={i}>{inline(item)}</li>
        ))}
      </ul>,
    );
    list = [];
  };
  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(line) ?? /^\d+\.\s+(.*)$/.exec(line);
    if (bullet) {
      list.push(bullet[1]!);
      continue;
    }
    flush();
    if (!line) continue;
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    blocks.push(
      heading ? (
        <p key={blocks.length} className="font-head text-[13px] leading-[1.3] font-bold mt-3 text-ink">
          {heading[1]}
        </p>
      ) : (
        <p key={blocks.length} className="my-2">
          {inline(line)}
        </p>
      ),
    );
  }
  flush();
  return <div className="font-text text-[15.5px] leading-[1.55] text-ink">{blocks}</div>;
}
