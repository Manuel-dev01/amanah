import { FaceMark } from "../people";

export interface GraphNode {
  id: string;
  x: number;
  y: number;
  size: number;
  /** Written under the face. Left out in a crowd. */
  named?: boolean;
}
export interface GraphEdge {
  from: string;
  to: string;
  counted: boolean;
}

/**
 * Who paid whom, as faces and arrows. Solid blue counts, dashed red doesn't:
 * the dashes say it without colour. `label` says the same in words.
 */
export function TradeGraph({
  nodes,
  edges,
  width,
  height,
  label,
  className,
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  width: number;
  height: number;
  label: string;
  className?: string;
}) {
  const at = new Map(nodes.map((node) => [node.id, node]));
  const both = (edge: GraphEdge) =>
    edges.some(({ from, to }) => from === edge.to && to === edge.from);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      style={{ maxWidth: width * 1.5 }}
    >
      {edges.map((edge) => {
        const a = at.get(edge.from);
        const b = at.get(edge.to);
        if (!a || !b) return null;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        const [ux, uy] = [dx / length, dy / length];
        // Two arrows between the same people bend apart.
        const bend = both(edge) ? 16 : 0;
        // Keeps arrows clear of the name under a face.
        const under = (node: GraphNode, down: number) => (node.named && down > 0 ? 20 * down : 0);
        const startGap = a.size / 2 + 3 + under(a, uy);
        const endGap = b.size / 2 + 6 + under(b, -uy);
        const [x1, y1] = [
          a.x + ux * startGap - uy * bend * 0.5,
          a.y + uy * startGap + ux * bend * 0.5,
        ];
        const [x2, y2] = [b.x - ux * endGap - uy * bend * 0.5, b.y - uy * endGap + ux * bend * 0.5];
        const [mx, my] = [(x1 + x2) / 2 - uy * bend, (y1 + y2) / 2 + ux * bend];
        const [hx, hy] = [x2 - mx, y2 - my];
        const head = Math.hypot(hx, hy);
        const [vx, vy] = [hx / head, hy / head];
        const tip = edge.counted && nodes.length > 10 ? 5 : 8;
        const colour = edge.counted ? "var(--color-line)" : "var(--color-problem)";
        return (
          <g key={`${edge.from}-${edge.to}`} stroke={colour} fill="none" strokeLinecap="round">
            <path
              d={`M${x1.toFixed(1)} ${y1.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`}
              strokeWidth={nodes.length > 10 ? 1.75 : 2.75}
              strokeDasharray={edge.counted ? undefined : "5 6"}
            />
            <path
              d={`M${(x2 - vx * tip - vy * tip * 0.7).toFixed(1)} ${(y2 - vy * tip + vx * tip * 0.7).toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}L${(x2 - vx * tip + vy * tip * 0.7).toFixed(1)} ${(y2 - vy * tip - vx * tip * 0.7).toFixed(1)}`}
              strokeWidth={nodes.length > 10 ? 1.75 : 2.75}
              strokeLinejoin="round"
            />
          </g>
        );
      })}
      {nodes.map((node) => (
        <g key={node.id}>
          <FaceMark name={node.id} x={node.x} y={node.y} size={node.size} />
          {node.named && (
            <text
              x={node.x}
              y={node.y + node.size / 2 + 15}
              textAnchor="middle"
              fill="var(--color-ink)"
              stroke="#fff"
              strokeWidth={4}
              paintOrder="stroke"
              className="font-bold"
              style={{ fontSize: 14 }}
            >
              {node.id}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

/** What the two kinds of arrow mean. */
export function GraphLegend({ counted, left }: { counted: string | null; left: string | null }) {
  const row = (text: string, dashed: boolean) => (
    <li className="flex items-center gap-2.5">
      <svg viewBox="0 0 36 8" aria-hidden className="w-9 shrink-0">
        <path
          d="M2 4H34"
          stroke={dashed ? "var(--color-problem)" : "var(--color-line)"}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={dashed ? "5 6" : undefined}
        />
      </svg>
      <span className="min-w-0">{text}</span>
    </li>
  );
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {counted && row(counted, false)}
      {left && row(left, true)}
    </ul>
  );
}
