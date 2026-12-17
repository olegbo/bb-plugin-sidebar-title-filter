import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  definePluginApp,
  experimental_useSidebarThreads,
  useBbNavigate,
} from "@get-bb/plugin-sdk/app";
import "./app.css";

const nativeListSelector =
  '[data-sidebar="content"] > [data-bb-plugin-root][data-bb-plugin="thread-list"]';

let nextMountId = 0;

const labels = navigator.language.startsWith("ru")
  ? { search: "Поиск по названиям чатов", clear: "Очистить поиск", empty: "Чаты не найдены", loading: "Загрузка чатов…", error: "Не удалось загрузить чаты" }
  : { search: "Filter chats by title", clear: "Clear search", empty: "No matching chats", loading: "Loading chats…", error: "Could not load chats" };

function Results({ query, clear }: { query: string; clear: () => void }) {
  const { threads, status } = experimental_useSidebarThreads();
  const navigate = useBbNavigate();
  if (status === "loading") return <p role="status">{labels.loading}</p>;
  if (status === "error") return <p role="status">{labels.error}</p>;

  const matches = threads.filter(
    (thread) => !thread.isHidden && !thread.isArchived &&
      thread.displayTitle.toLocaleLowerCase().includes(query),
  );

  return matches.length ? (
    <ul>
      {matches.map((thread) => (
        <li key={thread.id}>
          <a
            href={thread.href}
            title={thread.displayTitle}
            onClick={(event) => {
              if (event.button !== 0 || event.altKey || event.shiftKey) return;
              event.preventDefault();
              navigate.toThread(thread.id, { split: event.metaKey || event.ctrlKey });
              clear();
            }}
          >
            {thread.displayTitle}
          </a>
        </li>
      ))}
    </ul>
  ) : <p role="status">{labels.empty}</p>;
}

function SearchField({ target }: { target: HTMLElement }) {
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const savedScroll = useRef(0);
  const query = value.trim().toLocaleLowerCase();
  const searching = query !== "";

  useLayoutEffect(() => {
    const scrollArea = target.parentElement;
    if (!searching || !scrollArea) return;
    scrollArea.scrollTop = 0;
    return () => {
      scrollArea.scrollTop = savedScroll.current;
    };
  }, [searching, target]);

  function updateValue(value: string) {
    if (!searching && value.trim()) savedScroll.current = target.parentElement?.scrollTop ?? 0;
    setValue(value);
  }

  return (
    <div className="sidebar-title-filter" data-searching={searching || undefined}>
      <div className="sidebar-title-filter-field" role="search">
        <input
          ref={input}
          type="search"
          aria-label={labels.search}
          placeholder={labels.search}
          value={value}
          onChange={(event) => updateValue(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !value || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            updateValue("");
          }}
        />
        {value && (
          <button type="button" aria-label={labels.clear} onClick={() => {
            updateValue("");
            input.current?.focus();
          }}>×</button>
        )}
      </div>
      {searching && <Results query={query} clear={() => updateValue("")} />}
    </div>
  );
}

function SidebarFilter() {
  const [mounts, setMounts] = useState<ReadonlyMap<Element, HTMLElement>>(new Map());

  useLayoutEffect(() => {
    const targets = new Map<Element, HTMLElement>();
    let pendingFrame = 0;

    function sync() {
      pendingFrame = 0;
      const lists = document.querySelectorAll(nativeListSelector);
      let changed = false;
      for (const [list, target] of targets) {
        if (list.matches(nativeListSelector) && list.isConnected && target.nextSibling === list) continue;
        target.remove();
        targets.delete(list);
        changed = true;
      }
      for (const list of Array.from(lists)) {
        if (targets.has(list)) continue;
        const target = document.createElement("div");
        target.className = "sidebar-title-filter-mount";
        target.dataset.filterMountId = String(nextMountId++);
        list.before(target);
        targets.set(list, target);
        changed = true;
      }
      if (changed) setMounts(new Map(targets));
    }

    const observer = new MutationObserver(() => {
      if (!pendingFrame) pendingFrame = requestAnimationFrame(sync);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(pendingFrame);
      for (const target of targets.values()) target.remove();
    };
  }, []);

  return Array.from(mounts.values(), (target) =>
    createPortal(<SearchField target={target} />, target, target.dataset.filterMountId),
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "sidebar-title-filter", component: SidebarFilter });
});
