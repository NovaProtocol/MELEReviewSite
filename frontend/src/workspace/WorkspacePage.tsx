import { useCallback, useEffect, useRef, useState } from "react";
import {
  DockviewReact,
  themeAbyss,
  themeLight,
  type DockviewApi,
  type DockviewReadyEvent,
  type DockviewWillDropEvent,
  type IDockviewHeaderActionsProps,
  type IDockviewPanelProps,
} from "dockview";
import "dockview/dist/styles/dockview.css";
import { openPanel, onOpenPanel } from "../workspaceBus";
import { clearLocal, readLocal, syncWithServer, upload, writeLocal } from "./store";
import { Explorer, EMPTY_FILTERS, type ExplorerFilters, type ExplorerMode } from "../panels/Explorer";
import { ProblemsPanel, QuestionPanel } from "../panels/ProblemsPanel";
import { ResourcePanel, TaggedPanel } from "../panels/ResourcePanel";
import { Scientific } from "../panels/Scientific";
import { Converter } from "../panels/Converter";
import { FormulaSearch } from "../panels/FormulaSearch";
import { ToolFrame } from "../panels/ToolFrame";
import { QuizBuilderPanel, AdminPanel, SearchPanel } from "../panels/QuizBuilder";
import { WelcomePanel } from "../panels/WelcomePanel";
import { bootstrap } from "../tools";
import { canClose, mayStack, typeOf } from "./panelTypes";
import { PanelTab } from "./PanelTab";
import { ToolsButton } from "./ToolsButton";
import { FormulaSolverPanel } from "../panels/FormulaSolver";
import { DiagramsPanel } from "../panels/DiagramsPanel";
import { QuestionEditor, ResourceEditor } from "../pages/EditorPages";
import { PropertiesPanel } from "../panels/PropertiesPanel";
import { ActivityIcon } from "./ActivityIcon";
import { enforce as enforcePins, pinNew, trackSashes } from "./locked";
import { closePanel, setPanelCloser } from "./closing";

/* Everything is a panel, and every panel has a type.

   The type is a promise about where it may go, and dockview's will-drop hook is
   where that promise is kept: a calculator cannot be tabbed into a question, and
   the explorer cannot be tabbed at all. */

const components = {
  explorer: () => <ExplorerHost />,
  problems: (props: IDockviewPanelProps<{ topicId: string }>) => (
    <ProblemsPanel topicId={Number(props.params.topicId)} />
  ),
  question: (props: IDockviewPanelProps<{ questionId: string }>) => (
    <QuestionPanel questionId={Number(props.params.questionId)} />
  ),
  resource: (props: IDockviewPanelProps<{ topicId: string }>) => (
    <ResourcePanel topicId={Number(props.params.topicId)} />
  ),
  tagged: (props: IDockviewPanelProps<{ tag: string }>) => <TaggedPanel tag={props.params.tag} />,
  questionedit: (props: IDockviewPanelProps<{ questionId?: string }>) => (
    <QuestionEditor
      questionId={props.params.questionId ? Number(props.params.questionId) : undefined}
      onDone={(topicId, questionId) => {
        // Opening the question that was just written is what the writer wants next;
        // closing the editor leaves them where they were.
        if (topicId && questionId) {
          openPanel({
            kind: "question",
            title: `#${questionId}`,
            params: { questionId: String(questionId), topicId: String(topicId) },
          });
        }
        props.api.close();
      }}
    />
  ),
  pageedit: (props: IDockviewPanelProps<{ topicId: string; kind: string }>) => (
    <ResourceEditor topicId={Number(props.params.topicId)} kind={props.params.kind} />
  ),
  quiz: () => <QuizBuilderPanel />,
  admin: () => <AdminPanel />,
  search: () => <SearchPanel />,
  scientific: () => <Scientific />,
  converter: () => <Converter />,
  formula: () => <FormulaSearch />,
  solver: () => <FormulaSolverPanel />,
  diagrams: () => <DiagramsPanel />,
  properties: () => <PropertiesPanel />,
  tool: (props: IDockviewPanelProps<{ slug: string; title: string }>) => (
    <ToolFrame slug={props.params.slug} title={props.params.title} />
  ),
  welcome: () => <WelcomePanel />,
  filler: () => <div className="filler" />,
};

/* The explorer's mode and filters live above the panel: dockview does not
   re-render a panel when our own state changes. */
const explorerState = {
  mode: "problems" as ExplorerMode,
  filters: EMPTY_FILTERS as ExplorerFilters,
};
const explorerListeners = new Set<() => void>();

function ExplorerHost() {
  const [, force] = useState(0);
  useEffect(() => {
    const listener = () => force((n) => n + 1);
    explorerListeners.add(listener);
    return () => {
      explorerListeners.delete(listener);
    };
  }, []);
  return (
    <Explorer
      mode={explorerState.mode}
      onMode={(next) => {
        explorerState.mode = next;
        for (const listener of explorerListeners) listener();
      }}
      filters={explorerState.filters}
    />
  );
}

/* Placing a panel, by its type.

   The same rule as dragging, applied when we open something ourselves, because
   otherwise a calculator lands in the explorer's tab strip and the map disappears
   behind it. A panel joins an existing group of its own type when there is one;
   otherwise it gets a new column beside the explorer. */
function placePanel(api: DockviewApi, request: { kind: string; title: string; params?: Record<string, string> }) {
  const type = typeOf(request.kind);
  const key = identity(request.kind, request.params);

  // A question belongs with its problem list: that is the pairing the workspace is
  // for, and splitting it across columns loses the connection.
  if (request.kind === "question") {
    const list = api.panels.find((panel) => panel.id.startsWith("problems|"));
    if (list) {
      api.addPanel({
        id: `${key}:${Math.random().toString(36).slice(2, 8)}`,
        component: request.kind,
        title: request.title,
        params: request.params ?? {},
        position: { referencePanel: list.id, direction: "within" },
      });
      return;
    }
  }

  // Otherwise: an existing group of the same type, if it can take a tab.
  if (type !== "system") {
    const same = api.panels.find(
      (panel) =>
        panel.id !== request.kind &&
        typeOf(panel.id.split("|")[0]) === type &&
        panel.group.panels.length > 0
    );
    if (same) {
      api.addPanel({
        id: `${key}:${Math.random().toString(36).slice(2, 8)}`,
        component: request.kind,
        title: request.title,
        params: request.params ?? {},
        position: { referencePanel: same.id, direction: "within" },
      });
      return;
    }
  }

  /* A placeholder is a reserved seat, not a panel to work around: content takes its
     exact column and the placeholder leaves. Adding a new column instead is what
     made the explorer shrink, because a split re-divides the space it shares. */
  const welcome = api.panels.find((panel) => panel.id.startsWith("welcome|"));
  if (welcome && type !== "tools") {
    swapping = true;
    const panel = api.addPanel({
      id: `${key}:${Math.random().toString(36).slice(2, 8)}`,
      component: request.kind,
      title: request.title,
      params: request.params ?? {},
      position: { referencePanel: welcome.id, direction: "within" },
    });
    /* No pin here: the column existed already, and setting a width on it would
       shrink it to the pinned value. This add replaced a panel, it did not create a
       column. */
    panel.api.setActive();
    welcome.api.close();
    swapping = false;
    return;
  }

  /* Nothing new ever splits a column, because a split divides the space between two
     neighbours and resizes both. The map and the tools are fixed; the workspace
     absorbs whatever is left, so a new workspace panel goes *into* the workspace
     column and the column's own width does not change.

     A tool with no tool column yet needs one, and the only price that costs the
     reader is the workspace column narrowing slightly. That is the single case
     where a split is correct, and it is chosen rather than fallen into. */
  const toolGroup = api.panels.find((panel) => typeOf(panel.id.split("|")[0]) === "tools")?.group;
  if (type === "tools" && toolGroup) {
    // A tool always joins the tool column: a second column would take space from the
    // work, and the tools are one drawer rather than several.
    api.addPanel({
      id: `${key}:${Math.random().toString(36).slice(2, 8)}`,
      component: request.kind,
      title: request.title,
      params: request.params ?? {},
      position: { referencePanel: toolGroup.panels[0].id, direction: "within" },
    });
    return;
  }

  /* Only workspace panels join the workspace column. A tool with no tool column of
     its own needs one, and falling through to this branch is what put a calculator
     in the question's tab strip. */
  const workspaceGroup =
    type === "workspace"
      ? api.panels.find((panel) => typeOf(panel.id.split("|")[0]) === "workspace")?.group
      : undefined;
  if (workspaceGroup) {
    api.addPanel({
      id: `${key}:${Math.random().toString(36).slice(2, 8)}`,
      component: request.kind,
      title: request.title,
      params: request.params ?? {},
      position: { referencePanel: workspaceGroup.panels[0].id, direction: "within" },
    });
    return;
  }

  /* First of its kind: it needs a column, which is the one split this workspace
     makes. Tools go to the far right, so the map and the work stay where they are;
     anything else goes right of the map. */
  const anchor =
    type === "tools"
      ? api.panels[api.panels.length - 1]
      : api.panels.find((panel) => panel.id.startsWith("explorer|"));
  api.addPanel({
    id: `${key}:${Math.random().toString(36).slice(2, 8)}`,
    component: request.kind,
    title: request.title,
    params: request.params ?? {},
    position: anchor
      ? { referencePanel: anchor.id, direction: "right" }
      : api.panels.length
        ? { direction: "right" }
        : undefined,
  });
  /* The column is born at its pinned width. Correcting it on the next layout event
     is what made the first tool halve the workspace: the split had already been
     allocated by then. */
  pinNew(api);
}

/* While the closer is swapping a panel for the placeholder, reconcile must not run:
   mid-swap there is a placeholder and still a workspace panel, which is exactly the
   state the rule removes. Suppress, swap, then reconcile once at the end. */
let swapping = false;

/* The placeholder rule, as a statement about what exists rather than a reaction to
   what just happened. Called after every add and remove, it cannot drift. */
function reconcile(api: DockviewApi) {
  if (swapping) return;
  const workspaces = api.panels.filter(
    (panel) => typeOf(panel.id.split("|")[0]) === "workspace"
  );
  const welcome = api.panels.find((panel) => panel.id.startsWith("welcome|"));

  if (workspaces.length > 0) {
    // Real content is here: the placeholder has done its job.
    if (welcome) welcome.api.close();
    return;
  }

  if (welcome) return;
  if (api.panels.length === 0) return;

  /* The placeholder is only ever placed by the closer, which knows where the panel
     that died was. Placing it here, on a later event, is what made it land in the
     system column and what made closing it re-add it: reconcile cannot tell "the
     reader dismissed it" from "it was never there". */
  return;
}

const identity = (kind: string, params?: Record<string, string>) =>
  `${kind}|${Object.keys(params ?? {})
    .sort()
    .map((key) => `${key}=${params![key]}`)
    .join(",")}`;

export function WorkspacePage() {
  const [api, setApi] = useState<DockviewApi | null>(null);
  const [filters, setFilters] = useState<ExplorerFilters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const explorerPanel = useRef<string | null>(null);

  explorerState.filters = filters;

  /* Requests from the explorer and the rail. One panel per target, and a request
     for something already open raises it. A question tabs into its own problem
     list when there is one, which is the grouping that makes sense while working. */
  useEffect(() => {
    if (!api) return;
    return onOpenPanel((request) => {
      // Pin before the add: a constraint applied afterwards is a correction, and the
      // correction is what made the first tool halve the workspace.
      enforcePins(api);
      const key = identity(request.kind, request.params);
      const existing = api.panels.find((panel) => panel.id.startsWith(key));
      if (existing) {
        existing.api.setActive();
        return;
      }
      if (request.kind === "problems") {
        for (const panel of api.panels.filter((item) => item.id.startsWith("problems|"))) {
          panel.api.close();
        }
      }
      placePanel(api, request);
      reconcile(api);
    });
  }, [api]);

  const ready = useCallback((event: DockviewReadyEvent) => {
    const local = readLocal();
    if (local) {
      try {
        event.api.fromJSON(local.layout as never);
        setApi(event.api);
        /* Then reconcile with the server copy. A layout built on another machine
           wins if it is newer, and this browser adopts it without a reload. */
        void syncWithServer(local, null).then((winner) => {
          if (!winner) return;
          try {
            event.api.fromJSON(winner.layout as never);
          } catch (error) {
            /* a server layout this build cannot read is left for the next save */
            void error;
          }
        });
        return;
      } catch {
        clearLocal();
      }
    }
    const explorer = event.api.addPanel({
      id: "explorer|main",
      component: "explorer",
      title: "Explorer",
      params: {},
    });
    explorerPanel.current = explorer.id;
    setApi(event.api);
  }, []);

  /* A panel named in the address opens on load.

     This is what lets a saved link, a bookmark or a redirect from an older route land
     on the actual question instead of on an empty workspace. The parameters are read
     once: re-opening on every render would fight the reader closing a panel. */
  const restored = useRef(false);
  useEffect(() => {
    if (!api || restored.current) return;
    restored.current = true;
    const query = new URLSearchParams(window.location.search);
    const kind = query.get("panel");
    if (!kind) return;
    const params: Record<string, string> = {};
    for (const [key, value] of query.entries()) {
      if (key !== "panel") params[key] = value;
    }
    const titles: Record<string, string> = {
      question: params.questionId ? `#${params.questionId}` : "Question",
      problems: "Problems",
      resource: "Resources",
      solver: "Formula solver",
      converter: "Unit converter",
      scientific: "Scientific calculator",
      diagrams: "Cycle solver",
      properties: "Property tables",
      search: "Search",
      quiz: "Quiz builder",
      questionedit: params.questionId ? `Edit #${params.questionId}` : "Add a question",
      pageedit: params.kind ? `Edit ${params.kind}` : "Edit sheet",
    };
    openPanel({ kind, title: titles[kind] ?? kind, params });
  }, [api]);

  useEffect(() => {
    if (!api) return;
    // Dragging fires a change per frame; the account is written after the hand
    // stops, not during the drag.
    let timer: number | null = null;
    const save = () => {
      const savedAt = writeLocal(api);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => void upload(api, savedAt), 1200);
    };
    const disposable = api.onDidLayoutChange(save);
    return () => {
      disposable.dispose();
      if (timer) window.clearTimeout(timer);
    };
  }, [api]);

  /* One invariant, enforced after every change:

       a placeholder exists if and only if there is no workspace panel.

     Every previous version of this patched the transitions instead of stating the
     rule, which is how opening a calculator removed the placeholder: the close ran
     on "something opened" rather than on "a workspace panel opened".

     The panel that closes is handled by the closer below, which inserts the
     placeholder before the group empties and so keeps the geometry. This is the
     other half: clearing it when real content arrives, and restoring it if a
     layout somehow has neither. */
  useEffect(() => {
    if (!api) return;
    const disposableAdd = api.onDidAddPanel(() => reconcile(api));
    const disposableRemove = api.onDidRemovePanel(() => reconcile(api));
    return () => {
      disposableAdd.dispose();
      disposableRemove.dispose();
    };
  }, [api]);

  /* The map and the tools are fixed widths. This runs after every layout change,
     because a split re-divides the space and would take it from them. */
  useEffect(() => {
    if (!api) return;
    const apply = () => enforcePins(api);
    const untrack = trackSashes(api);
    // The first pass runs after the grid has measured itself.
    const first = window.setTimeout(apply, 0);
    const disposable = api.onDidLayoutChange(apply);
    return () => {
      window.clearTimeout(first);
      untrack();
      disposable.dispose();
    };
  }, [api]);

  /* Closing a panel must not move anything else.

     dockview drops a group when its last panel leaves and hands the space to a
     neighbour, which is how closing a question widened the explorer. So the last
     workspace panel in a column is replaced by the placeholder before it goes: the
     column keeps its geometry, and the tools and the map stay where they were. */
  useEffect(() => {
    if (!api) return;

    setPanelCloser((panel) => {
      const kind = panel.id.split("|")[0];

      /* The map and the seat are structural: closing either reflows the window.
         Neither has a close button, and neither is closed from here. */
      if (kind === "explorer" || kind === "welcome") return;

      const group = api.groups.find((item) =>
        item.panels.some((item) => item.id === panel.id)
      );
      const siblings = group?.panels.filter((item) => item.id !== panel.id) ?? [];
      /* Swap only when this would leave the column with no workspace panel at all.
         Any other close is an ordinary one: the column keeps something, so there is
         no geometry to protect. */
      const isLastWorkspace =
        typeOf(kind) === "workspace" &&
        !siblings.some((item) => typeOf(item.id.split("|")[0]) === "workspace");

      if (!group || !isLastWorkspace) {
        panel.close();
        return;
      }

      // Swap: placeholder in, panel out, with reconcile held off for the middle.
      swapping = true;
      const temporary = `welcome|${Math.random().toString(36).slice(2, 6)}`;
      api.addPanel({
        id: temporary,
        component: "welcome",
        title: "Start here",
        position: { referencePanel: panel.id, direction: "within" },
      });
      api.getPanel(temporary)?.api.setActive();
      panel.close();
      // The swap is done: there is a placeholder and no workspace panel, which is
      // the state the rule wants, so reconciling now is a no-op.
      swapping = false;
      reconcile(api);
    });

    return () => setPanelCloser(null);
  }, [api]);

  /* The type rule, at the one moment dockview asks: joining a tab strip. Splits
     and floats are always allowed, because a column of panels is still legible. */
  function willDrop(event: DockviewWillDropEvent) {
    if (event.kind !== "tab") return;
    const moving = event.getData()?.panelId;
    const target = event.group?.panels?.[0]?.id;
    if (!moving || !target) return;
    const from = moving.split("|")[0];
    const into = target.split("|")[0];
    if (typeOf(from) === "system" || typeOf(into) === "system") {
      event.preventDefault();
      return;
    }
    if (!mayStack(from, into)) event.preventDefault();
  }

  function switchExplorer(next: ExplorerMode) {
    if (!api) return;
    explorerState.mode = next;
    for (const listener of explorerListeners) listener();
    const current = api.panels.find((panel) => panel.id.startsWith("explorer|"));
    if (current) {
      current.api.setActive();
      return;
    }
    const panel = api.addPanel({
      id: "explorer|main",
      component: "explorer",
      title: "Explorer",
      params: {},
      position: { direction: "left" },
    });
    explorerPanel.current = panel.id;
  }

  return (
    <div className="workspace-body">
      <nav className="activity" aria-label="Workspace">
        <ActivityButton icon="library" label="Library" onClick={() => switchExplorer("library")} />
        <ActivityButton icon="explorer" label="Problems" onClick={() => switchExplorer("problems")} />
        <ActivityButton icon="tags" label="Tags" onClick={() => switchExplorer("tags")} />
        <ActivityButton
          icon="search"
          label="Search"
          onClick={() => openPanel({ kind: "search", title: "Search" })}
        />
        <ActivityButton
          icon="quiz"
          label="Quiz"
          onClick={() => openPanel({ kind: "quiz", title: "Quiz builder" })}
        />
        {bootstrap.viewer.is_admin && (
          <ActivityButton
            icon="admin"
            label="Admin"
            onClick={() => openPanel({ kind: "admin", title: "Admin" })}
          />
        )}

        <span className="activity__gap" />

        <ToolsButton api={api} />
      </nav>

      <div className="workspace-dock">
        <DockviewReact
          className="workspace-dock__inner"
          theme={document.documentElement.dataset.theme === "dark" ? themeAbyss : themeLight}
          components={components}
          defaultTabComponent={PanelTab}
          onReady={ready}
          onWillDrop={willDrop}
          rightHeaderActionsComponent={(props: IDockviewHeaderActionsProps) => (
            <HeaderActions
              props={props}
              filtersOpen={filtersOpen}
              onFilters={() => setFiltersOpen((open) => !open)}
            />
          )}
          watermarkComponent={() => (
            <div className="workspace-empty">
              <p>Open something on the left.</p>
              <p className="muted">Panels drag, dock, tab and resize.</p>
            </div>
          )}
        />

        {filtersOpen && (
          <FiltersPopover
            filters={filters}
            onChange={setFilters}
            onClose={() => setFiltersOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

function HeaderActions({
  props,
  filtersOpen,
  onFilters,
}: {
  props: IDockviewHeaderActionsProps;
  filtersOpen: boolean;
  onFilters: () => void;
}) {
  const panel = props.activePanel;
  if (!panel) return null;
  const kind = panel.id.split("|")[0];
  const isExplorer = kind === "explorer";

  return (
    <span className="header-actions">
      {isExplorer && (
        <button
          type="button"
          className={`workspace-float${filtersOpen ? " is-on" : ""}`}
          title="Filters"
          aria-label="Filters"
          onClick={onFilters}
        >
          <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
            <path d="M3 5h18l-7 8v6l-4 2v-8Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
          </svg>
        </button>
      )}
      {canClose(kind) && (
        <button
          type="button"
          className="workspace-float"
          title="Close"
          aria-label="Close this panel"
          onClick={() => closePanel(panel.api)}
        >
          <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" strokeWidth="1.7" />
          </svg>
        </button>
      )}
    </span>
  );
}

/* The filters beside the explorer rather than inside it: one control for one tree,
   so the tree stays the thing you read. */
function FiltersPopover({
  filters,
  onChange,
  onClose,
}: {
  filters: ExplorerFilters;
  onChange: (next: ExplorerFilters) => void;
  onClose: () => void;
}) {
  return (
    <div className="filters" role="dialog" aria-label="Filters">
      <header className="filters__head">
        <span>Filters</span>
        <button type="button" className="link" onClick={onClose}>
          close
        </button>
      </header>

      <label className="filters__row">
        Answers
        <select
          value={filters.answered}
          onChange={(event) =>
            onChange({ ...filters, answered: event.target.value as ExplorerFilters["answered"] })
          }
        >
          <option value="all">All</option>
          <option value="answered">Answered</option>
          <option value="unanswered">Unanswered</option>
        </select>
      </label>

      <label className="filters__row">
        Kind
        <select
          value={filters.kind}
          onChange={(event) =>
            onChange({ ...filters, kind: event.target.value as ExplorerFilters["kind"] })
          }
        >
          <option value="">Any</option>
          <option value="identification">Identification</option>
          <option value="computation">Computation</option>
        </select>
      </label>

      <label className="filters__check">
        <input
          type="checkbox"
          checked={filters.hasSolution}
          onChange={(event) => onChange({ ...filters, hasSolution: event.target.checked })}
        />
        Has a solution
      </label>

      <label className="filters__check">
        <input
          type="checkbox"
          checked={filters.withImages}
          onChange={(event) => onChange({ ...filters, withImages: event.target.checked })}
        />
        Has a figure
      </label>

      <button type="button" className="btn btn-sm" onClick={() => onChange(EMPTY_FILTERS)}>
        Reset
      </button>
    </div>
  );
}

function ActivityButton({
  icon,
  label,
  onClick,
}: {
  icon: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="activity__button" onClick={onClick} title={label} aria-label={label}>
      <ActivityIcon name={icon} />
      <span>{label}</span>
    </button>
  );
}

