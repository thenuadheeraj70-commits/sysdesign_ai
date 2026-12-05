import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  MarkerType,
  Position,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { buildSystemMap } from "../systemMapLayout.js";
import { useCatalog } from "../catalog.jsx";

/**
 * Editable diagram. Drag nodes to move them, drag from one node's handle to another
 * to connect them, click a node or a line to edit it, press Delete to remove the
 * selection. Node positions are view-only; the architecture itself lives in the parent.
 */
export default function ArchitectureDiagram(props) {
  return (
    <ReactFlowProvider>
      <Diagram {...props} />
    </ReactFlowProvider>
  );
}

function Diagram({
  architecture,
  selectedId,
  selectedEdge,
  onSelect,
  onSelectEdge,
  onConnect,
  onDeleteSelection,
  onAdd,
  undo,
  redo,
  initialPositions,
  onPositions,
}) {
  const rf = useReactFlow();
  const { components, connections } = architecture;

  const graph = useMemo(() => buildSystemMap({ components, connections }), [components, connections]);
  const auto = graph.positions;
  const [showSuggested, setShowSuggested] = useState(true);
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const trace = showSuggested && !selectedId && !selectedEdge && graph.trace.length > 0;
  const shownConnections = selectedEdge
    ? graph.edges.filter(
        ({ source, target }) => source === selectedEdge.source && target === selectedEdge.target
      )
    : selectedId
      ? graph.edges.filter(({ source, target }) => source === selectedId || target === selectedId)
      : trace
        ? graph.trace
        : graph.edges;
  const highlighted = new Set(shownConnections.map(({ id }) => id));

  // Rebuild nodes from the architecture, keeping positions the user dragged to.
  useEffect(() => {
    setNodes((previous) =>
      components.map((c) => {
        const old = previous.find((n) => n.id === c.id);
        return {
          ...(old ?? {}),
          id: c.id,
          sourcePosition: Position.Right,
          targetPosition: Position.Left,
          position: old?.position ?? initialPositions?.[c.id] ?? auto[c.id],
          data: {
            label: (
              <div className="flow-node">
                {trace && graph.traceNodes.has(c.id) && (
                  <span className="trace-step">{graph.traceNodes.get(c.id)}</span>
                )}
                <div className="flow-node-name">{c.name}</div>
                <div className="flow-node-meta">
                  {c.type} · {c.provider}
                </div>
              </div>
            ),
          },
          selected: c.id === selectedId,
        };
      })
    );
  }, [components, auto, selectedId, setNodes, initialPositions, trace, graph]);

  // Report where everything is (after dragging settles) so the parent can save and compare it.
  useEffect(() => {
    if (!onPositions || nodes.length === 0) return undefined;
    const timer = setTimeout(() => {
      const map = {};
      for (const n of nodes) map[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
      onPositions(map);
    }, 300);
    return () => clearTimeout(timer);
  }, [nodes, onPositions]);

  const edgeIds = new Set();
  const edges = graph.edges.map((c) => {
    const key = `${c.source}->${c.target}`;
    const id = edgeIds.has(key) ? `${key}:${c.id}` : key;
    edgeIds.add(key);
    const selected = selectedEdge?.source === c.source && selectedEdge?.target === c.target;
    const emphasized = highlighted.has(c.id) && (trace || selectedId || selected);
    const color = emphasized ? "#ccf53b" : "#89988a";
    return {
      id,
      source: c.source,
      target: c.target,
      type: auto[c.source].x < auto[c.target].x ? "smoothstep" : "default",
      label: selected ? c.label : undefined,
      selected,
      markerEnd: { type: MarkerType.ArrowClosed, color },
      style: { stroke: color, strokeWidth: emphasized ? 2.4 : 1.5, opacity: trace && !emphasized ? 0.46 : 1 },
    };
  });

  const relayout = useCallback(() => {
    setNodes((ns) => ns.map((n) => ({ ...n, position: auto[n.id] ?? n.position })));
    setTimeout(() => rf.fitView({ duration: 250, padding: 0.15 }), 50);
  }, [auto, rf, setNodes]);

  return (
    <div className="diagram-wrap">
      <Toolbar components={components} onAdd={onAdd} onRelayout={relayout} undo={undo} redo={redo} />
      {graph.trace.length > 0 && (
        <div className="diagram-modes" aria-label="Connections shown">
          <button
            className="secondary"
            type="button"
            aria-pressed={Boolean(trace)}
            onClick={() => {
              onSelect(null);
              onSelectEdge(null);
              setShowSuggested(true);
            }}
          >
            Suggested flow
          </button>
          <button
            className="secondary"
            type="button"
            aria-pressed={!showSuggested && !selectedId && !selectedEdge}
            onClick={() => {
              onSelect(null);
              onSelectEdge(null);
              setShowSuggested(false);
            }}
          >
            All connections
          </button>
        </div>
      )}
      {components.length === 0 ? (
        <div className="diagram diagram-empty">No components. Use "Add component" to start.</div>
      ) : (
        <div className="diagram">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            fitView
            fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
            minZoom={0.1}
            zoomOnScroll={false}
            nodesDraggable
            deleteKeyCode={["Backspace", "Delete"]}
            onNodeClick={(_, n) => onSelect(n.id)}
            onEdgeClick={(_, e) => onSelectEdge({ source: e.source, target: e.target })}
            onPaneClick={() => {
              onSelect(null);
              onSelectEdge(null);
            }}
            onConnect={(p) => onConnect(p.source, p.target)}
            // One event for everything a Delete key press removes (components and their connections),
            // so it is one undo step.
            onDelete={({ nodes: gone, edges: lines }) =>
              onDeleteSelection(
                gone.map((n) => n.id),
                lines.map((e) => ({ source: e.source, target: e.target }))
              )
            }
          >
            <Background gap={20} color="#36433a" />
            <Controls />
            <MiniMap />
          </ReactFlow>
        </div>
      )}
      {components.length > 0 && (
        <section className="workspace-flow-steps" aria-label="Connection details">
          <h4>
            {selectedId
              ? `Connections for ${graph.byId.get(selectedId)?.name ?? "component"}`
              : selectedEdge
                ? "Selected connection"
                : trace
                  ? "Suggested flow"
                  : "All connections"}
          </h4>
          {shownConnections.length ? (
            <ol>
              {shownConnections.map((link) => (
                <li key={link.id}>
                  <strong>
                    {graph.byId.get(link.source).name} <span>→</span> {graph.byId.get(link.target).name}
                  </strong>
                  {link.label && <div>{link.label}</div>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">No connected components.</p>
          )}
        </section>
      )}
      <p className="hint">
        Drag from one component's edge to another to connect them. Click a component or a line to edit it;
        press Delete to remove it.
      </p>
    </div>
  );
}

function Toolbar({ components, onAdd, onRelayout, undo, redo }) {
  const { types, providers } = useCatalog();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("compute");
  const [provider, setProvider] = useState(components[0]?.provider ?? "aws");

  function submit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd({ name: name.trim(), type, provider });
    setName("");
    setOpen(false);
  }

  return (
    <div className="diagram-toolbar">
      <div className="toolbar-row">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Cancel" : "Add component"}
        </button>
        <button type="button" className="secondary" onClick={onRelayout} disabled={components.length === 0}>
          Auto-layout
        </button>
        <button type="button" className="secondary" onClick={undo.run} disabled={!undo.enabled}>
          Undo
        </button>
        <button type="button" className="secondary" onClick={redo.run} disabled={!redo.enabled}>
          Redo
        </button>
      </div>
      {open && (
        <form className="add-form" onSubmit={submit}>
          <label>
            Name
            <input
              value={name}
              maxLength={200}
              autoFocus
              placeholder="e.g. Search Service"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Type
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {types.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Provider
            <select value={provider} onChange={(e) => setProvider(e.target.value)}>
              {providers.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={!name.trim()}>
            Add
          </button>
        </form>
      )}
    </div>
  );
}
