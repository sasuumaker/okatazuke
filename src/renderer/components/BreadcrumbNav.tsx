interface BreadcrumbNavProps {
  breadcrumbs: Array<{ name: string; path: string }>
  onNavigate: (path: string) => void
}

export default function BreadcrumbNav({ breadcrumbs, onNavigate }: BreadcrumbNavProps) {
  return (
    <div className="file-header">
      {breadcrumbs.map((crumb, i) => (
        <span key={crumb.path}>
          {i > 0 && <span className="sep"> / </span>}
          <button onClick={() => onNavigate(crumb.path)} title={crumb.path}>
            {crumb.name}
          </button>
        </span>
      ))}
    </div>
  )
}
