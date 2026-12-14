import { parse, type DefaultTreeAdapterMap } from "parse5";
import { ctaPaths } from "../admin/page-ctas.js";

// Only inspect the HTML already produced by the local original. No URL fetching.
export function countCheckoutLinks(html: string): number[] | null {
  const counts = ctaPaths.map(() => 0);
  const stack: DefaultTreeAdapterMap["node"][] = [parse(html)];
  while (stack.length) {
    const node = stack.pop()!;
    if (
      "tagName" in node &&
      node.namespaceURI === "http://www.w3.org/1999/xhtml"
    ) {
      if (node.tagName === "base" && node.attrs.some((a) => a.name === "href"))
        return null;
      if (node.tagName === "a") {
        const href = node.attrs.find((a) => a.name === "href")?.value;
        const index = ctaPaths.findIndex((path) => path === href);
        if (index >= 0) counts[index]++;
      }
    }
    if ("childNodes" in node)
      for (const child of node.childNodes) stack.push(child);
  }
  return counts;
}
