import type { AppTab } from '../types';
import { MAP_BUTTON, TABS } from '../tabs';

interface TabBarProps {
  activeTab: AppTab;
  mapVisible: boolean;
  onSelectTab: (tab: AppTab) => void;
  onToggleMap: () => void;
}

/**
 * The bottom bar.
 *
 * Fixed to the bottom, never scrolling with the content, and padded by the
 * height of the system navigation bar so that neither gesture navigation nor the
 * three buttons cover it. Every target is at least 56 points tall.
 */
export function TabBar({ activeTab, mapVisible, onSelectTab, onToggleMap }: TabBarProps) {
  const MapIcon = MAP_BUTTON.Icon;

  return (
    <nav
      aria-label="Main sections"
      className="tab-bar lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--surface)] border-t border-[var(--border)]"
    >
      <div className="grid grid-cols-5 items-stretch">
        {TABS.map(({ id, label, spoken, Icon }) => {
          const active = !mapVisible && activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-label={spoken}
              aria-current={active ? 'page' : undefined}
              className={`tab-button ${active ? 'tab-button-active' : ''}`}
            >
              <Icon className="w-6 h-6" aria-hidden="true" strokeWidth={active ? 2.6 : 2} />
              <span className="tab-label">{label}</span>
              <span className={`tab-underline ${active ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" />
            </button>
          );
        })}

        <button
          type="button"
          onClick={onToggleMap}
          aria-label={MAP_BUTTON.spoken}
          aria-pressed={mapVisible}
          className={`tab-button ${mapVisible ? 'tab-button-active' : ''}`}
        >
          <MapIcon className="w-6 h-6" aria-hidden="true" strokeWidth={mapVisible ? 2.6 : 2} />
          <span className="tab-label">{MAP_BUTTON.label}</span>
          <span className={`tab-underline ${mapVisible ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
