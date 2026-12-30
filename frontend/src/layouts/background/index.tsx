import { FiMoon, FiSun } from 'react-icons/fi';
import Brand from '@/components/Brand';
import { useSettings } from '@/contexts/settings';
import './access.css';

export default function AccessLayout({ children }: { children: React.ReactNode }) {
  const { darkMode, setDarkMode } = useSettings();
  return (
    <div className="access-layout">
      <button
        type="button"
        className="access-theme icon-button cursor-pointer"
        onClick={() => setDarkMode(!darkMode)}
        aria-label={darkMode ? 'Use light theme' : 'Use dark theme'}
      >
        {darkMode ? <FiSun /> : <FiMoon />}
      </button>
      <div className="access-shell">
        <div className="access-lockup">
          <svg className="access-orbit" aria-hidden="true" viewBox="0 0 480 420" fill="none">
            <g stroke="#427080" strokeWidth=".8">
              <circle cx="240" cy="210" r="174" />
              <circle cx="240" cy="210" r="145" strokeDasharray="3 6" />
              <path d="M240 0v420M0 210h480M20 394 460 26" strokeDasharray="4 6" />
              <ellipse cx="240" cy="210" rx="268" ry="112" transform="rotate(-40 240 210)" />
            </g>
            <g fill="#5be0ca">
              <circle cx="414" cy="210" r="4" />
              <circle cx="240" cy="36" r="4" />
              <circle cx="107" cy="322" r="4" />
            </g>
          </svg>
          <Brand />
        </div>
        {children}
      </div>
    </div>
  );
}
