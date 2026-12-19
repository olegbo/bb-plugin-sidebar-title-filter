import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  definePluginApp,
  experimental_ProviderIcon as ProviderIcon,
  experimental_ThreadStatusGlyph as ThreadStatusGlyph,
  experimental_useProviders,
  experimental_useSidebarThreads,
  ThreadTitle,
  useBbNavigate,
} from "@get-bb/plugin-sdk/app";
import "./app.css";
import { createTitleMatcher, normalizeTitle } from "./title-search";

const nativeListSelector =
  '[data-sidebar="content"] > [data-bb-plugin-root][data-bb-plugin="thread-list"]';

// iPadOS can advertise a Mac user agent when using desktop websites.
const isAppleMobile =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 0);

let nextMountId = 0;

interface SearchMount {
  id: number;
  scrollArea: HTMLElement;
  field: HTMLElement;
  results: HTMLElement;
}

const labels = navigator.language.startsWith("ru")
  ? { search: "Поиск по названиям чатов", clear: "Очистить поиск", empty: "Чаты не найдены", loading: "Загрузка чатов…", error: "Не удалось загрузить чаты" }
  : { search: "Filter chats by title", clear: "Clear search", empty: "No matching chats", loading: "Loading chats…", error: "Could not load chats" };

function Results({ query, clear }: { query: string; clear: () => void }) {
  const { threads, status } = experimental_useSidebarThreads();
  const { providers } = experimental_useProviders();
  const navigate = useBbNavigate();
  if (status === "loading") return <p role="status">{labels.loading}</p>;
  if (status === "error") return <p role="status">{labels.error}</p>;

  const matchTitle = createTitleMatcher(query);
  const matches = threads
    .filter((thread) => !thread.isHidden && !thread.isArchived)
    .map((thread) => ({ thread, distance: matchTitle(thread.displayTitle) }))
    .filter(({ distance }) => Number.isFinite(distance))
    .sort((a, b) => a.distance - b.distance);
  const providersById = new Map(providers.map((provider) => [provider.id, provider]));

  return matches.length ? (
    <ul>
      {matches.map(({ thread }) => {
        const provider = providersById.get(thread.providerId);
        return (
          <li className="sidebar-title-filter-row" key={thread.id}>
            <a
              href={thread.href}
              aria-label={thread.displayTitle}
              title={thread.displayTitle}
              data-sidebar-thread-id={thread.id}
              data-sidebar-thread-shortcut-target=""
              onClick={(event) => {
                if (event.button !== 0 || event.altKey || event.shiftKey) return;
                event.preventDefault();
                navigate.toThread(thread.id, { split: event.metaKey || event.ctrlKey });
                clear();
              }}
            />
            {/* Project Title Prefix attaches its icon before this title group. */}
            <span className="contents" aria-hidden="true">
              <span className="sidebar-title-filter-title-group">
                {provider && (
                  <ProviderIcon
                    providerKind="agent"
                    provider={provider}
                    className="sidebar-title-filter-provider"
                  />
                )}
                <span className="sidebar-title-filter-title" title={thread.displayTitle}>
                  <ThreadTitle threadId={thread.id} />
                </span>
              </span>
            </span>
            <ThreadStatusGlyph indicator={thread.indicator} />
          </li>
        );
      })}
    </ul>
  ) : <p role="status">{labels.empty}</p>;
}

function SearchField({ mount }: { mount: SearchMount }) {
  const [value, setValue] = useState("");
  const [atTop, setAtTop] = useState(() => mount.scrollArea.scrollTop <= 0);
  const input = useRef<HTMLInputElement>(null);
  const savedScroll = useRef(0);
  const query = normalizeTitle(value.trim());
  const searching = query !== "";

  useLayoutEffect(() => {
    const { scrollArea } = mount;
    const syncVisibility = () => setAtTop(scrollArea.scrollTop <= 0);
    scrollArea.addEventListener("scroll", syncVisibility, { passive: true });
    syncVisibility();
    return () => scrollArea.removeEventListener("scroll", syncVisibility);
  }, [mount]);

  useLayoutEffect(() => {
    if (!searching) return;
    const { scrollArea } = mount;
    scrollArea.scrollTop = 0;
    return () => {
      scrollArea.scrollTop = savedScroll.current;
    };
  }, [searching, mount]);

  function updateValue(value: string) {
    if (!searching && value.trim()) savedScroll.current = mount.scrollArea.scrollTop;
    setValue(value);
  }

  return <>
    {createPortal(
      <div className="sidebar-title-filter-reveal" data-expanded={atTop} inert={!atTop}>
        <div className="sidebar-title-filter-reveal-content">
          <div className="sidebar-title-filter">
            <div className="sidebar-title-filter-field" role="search">
              <input
                ref={input}
                type="search"
                data-apple-mobile={isAppleMobile || undefined}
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
          </div>
        </div>
      </div>,
      mount.field,
    )}
    {searching && createPortal(
      <div className="sidebar-title-filter">
        <Results query={query} clear={() => updateValue("")} />
      </div>,
      mount.results,
    )}
  </>;
}

function SidebarFilter() {
  const [mounts, setMounts] = useState<readonly SearchMount[]>([]);

  useLayoutEffect(() => {
    const targets = new Map<Element, SearchMount>();
    let pendingFrame = 0;

    function sync() {
      pendingFrame = 0;
      const lists = document.querySelectorAll(nativeListSelector);
      let changed = false;
      for (const [list, mount] of targets) {
        if (list.isConnected && list.parentElement === mount.scrollArea &&
          mount.field.nextElementSibling === mount.scrollArea &&
          mount.results.nextElementSibling === list) continue;
        mount.field.remove();
        mount.results.remove();
        targets.delete(list);
        changed = true;
      }
      for (const list of Array.from(lists)) {
        if (targets.has(list)) continue;
        const scrollArea = list.parentElement;
        if (!scrollArea) continue;
        const field = document.createElement("div");
        field.className = "sidebar-title-filter-header";
        const results = document.createElement("div");
        results.className = "sidebar-title-filter-results";
        scrollArea.before(field);
        list.before(results);
        targets.set(list, { id: nextMountId++, scrollArea, field, results });
        changed = true;
      }
      if (changed) setMounts(Array.from(targets.values()));
    }

    const observer = new MutationObserver(() => {
      if (!pendingFrame) pendingFrame = requestAnimationFrame(sync);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(pendingFrame);
      for (const mount of targets.values()) {
        mount.field.remove();
        mount.results.remove();
      }
    };
  }, []);

  return mounts.map((mount) => <SearchField key={mount.id} mount={mount} />);
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "sidebar-title-filter", component: SidebarFilter });
});
