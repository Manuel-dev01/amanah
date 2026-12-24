import type { ReactNode } from "react";
import { Screen } from "./frame";

/** Long-form text: policies and API docs. English only for now. */
export function Prose({ children }: { children: ReactNode }) {
  return (
    <Screen title="Amanah">
      <article
        lang="en"
        className="[&_code]:bg-wash [&_pre]:bg-ink space-y-4 pb-6 [&_:not(pre)>code]:break-words [&_code]:rounded-sm [&_code]:px-1 [&_code]:font-mono [&_code]:text-sm [&_h1]:text-3xl [&_h2]:pt-4 [&_h2]:text-xl [&_li]:mt-1 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:p-4 [&_pre]:text-white [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-5"
      >
        {children}
      </article>
    </Screen>
  );
}
