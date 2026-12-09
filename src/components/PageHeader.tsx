import { ChevronLeft } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

export default function PageHeader({ title, breadcrumbs = [] }: { title: string; breadcrumbs?: BreadcrumbItem[] }) {
  return (
    <div className="page-heading">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <ol>
          {breadcrumbs.map((item, index) => (
            <li key={`${item.label}-${index}`}>
              {item.onClick ? (
                <button type="button" onClick={item.onClick}>{item.label}</button>
              ) : <span>{item.label}</span>}
              <ChevronLeft size={13} aria-hidden="true" />
            </li>
          ))}
          <li aria-current="page"><span>{title}</span></li>
        </ol>
      </nav>
      <h1 className="page-title">{title}</h1>
    </div>
  );
}
