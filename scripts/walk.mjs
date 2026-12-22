/** Visits every node of an ESTree syntax tree. */
export function simple(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key in node) {
    const child = node[key];
    if (Array.isArray(child)) child.forEach((item) => simple(item, visit));
    else if (child && typeof child === 'object') simple(child, visit);
  }
}
