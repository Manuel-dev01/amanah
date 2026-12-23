import type { ReactNode } from "react";

/** Long-form text: policies and API docs. */
export function Prose({ children }: { children: ReactNode }) {
  return (
    <article
      lang="en"
      className="[&_code]:bg-muted [&_pre]:bg-foreground [&_pre]:text-background space-y-4 [&_code]:rounded-sm [&_code]:px-1 [&_code]:font-mono [&_code]:text-sm [&_h1]:text-3xl [&_h1]:font-extrabold [&_h1]:tracking-tight [&_h2]:pt-4 [&_h2]:text-xl [&_h2]:font-extrabold [&_h2]:tracking-tight [&_li]:mt-1 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:p-4 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-5"
    >
      {children}
    </article>
  );
}
