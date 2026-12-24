/** Visual marker only. Existing owner checks and server rules remain authoritative. */
export function AdminBadge():JSX.Element{
  return <span className="settings-admin-badge" title="Только подтверждённому администратору">Админ</span>;
}
