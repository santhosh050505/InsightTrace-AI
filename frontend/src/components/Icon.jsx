const paths = {
  Overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Analytics: 'M3 3v18h18 M7 16v-4 M12 16V6 M17 16V9',
  Sources: 'M3 6c0-4 18-4 18 0s-18 4-18 0z M3 6v12c0 4 18 4 18 0V6 M3 12c0 4 18 4 18 0',
  Feedback: 'M3 4h18v13H9l-6 4z M7 8h10 M7 12h7',
  Incidents: 'M12 3 2 21h20z M12 9v5 M12 17v1',
  Investigator: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M15 15l6 6',
  Reports: 'M5 2h9l5 5v15H5z M14 2v6h5 M8 12h8 M8 16h6',
  Settings: 'M3 7h8m4 0h6 M3 17h3m4 0h11 M11 4h4v6h-4z M6 14h4v6H6z',
  Menu: 'M3 5h18 M3 12h18 M3 19h18',
  Account: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M4 21a8 8 0 0 1 16 0',
};
export function Icon({ name }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
