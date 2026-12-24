/** 浏览器端 XPath 辅助（用于 Kazumi 规则）。 */

export function evaluateXPath(doc: Document, expression: string, context?: Node): Node[] {
  const expr = expression.trim();
  if (!expr) return [];
  try {
    const result = doc.evaluate(
      expr,
      context ?? doc,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
      null,
    );
    const nodes: Node[] = [];
    for (let i = 0; i < result.snapshotLength; i++) {
      const node = result.snapshotItem(i);
      if (node) nodes.push(node);
    }
    return nodes;
  } catch {
    return [];
  }
}

/** 把 Kazumi 规则里的相对 XPath（常写成 `//...`）转换为相对上下文节点的表达式。 */
export function relativeXPath(expression: string): string {
  const expr = expression.trim();
  if (!expr || expr === '.') return '.';
  if (expr.startsWith('.//') || expr.startsWith('./')) return expr;
  if (expr.startsWith('//')) return `.${expr}`;
  if (expr.startsWith('/')) return `.${expr}`;
  return `.//${expr}`;
}

export function nodeText(node: Node | undefined): string {
  return node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

export function nodeHref(node: Node | undefined): string {
  if (!node) return '';
  if (node instanceof Element) {
    const direct = node.getAttribute('href');
    if (direct?.trim()) return direct.trim();
    const anchor = node.querySelector('a[href]');
    if (anchor) return anchor.getAttribute('href')?.trim() || '';
    return '';
  }
  return '';
}
