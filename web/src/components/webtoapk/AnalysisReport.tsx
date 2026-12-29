import type { ReactNode } from 'react';
import { formatBytes, type StudioAnalysis } from '../../lib/studio';
import { Glyph } from './ui';

type TreeNode = {
  name: string;
  path: string;
  children: Map<string, TreeNode>;
  size: number;
  isFile: boolean;
};

function buildTree(files: Array<{ path: string; size: number }>): TreeNode[] {
  const root: TreeNode = { name: '', path: '', children: new Map(), size: 0, isFile: false };
  for (const file of files) {
    const parts = file.path.split('/');
    let node = root;
    let currentPath = '';
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isFile = i === parts.length - 1;
      let child = node.children.get(part);
      if (!child) {
        child = { name: part, path: currentPath, children: new Map(), size: 0, isFile };
        node.children.set(part, child);
      }
      if (isFile) child.size = file.size;
      child.isFile = child.isFile || isFile;
      node = child;
    }
  }
  const sortNodes = (nodes: TreeNode[]): TreeNode[] =>
    nodes
      .sort((a, b) => {
        if (a.isFile !== b.isFile) return a.isFile ? 1 : -1;
        return a.name.localeCompare(b.name);
      })
      .map((node) => ({ ...node, children: new Map(sortNodes([...node.children.values()]).map((child) => [child.name, child])) }));
  return sortNodes([...root.children.values()]);
}

function TreeItem({ node, depth }: { node: TreeNode; depth: number }): ReactNode {
  const children = node.isFile ? [] : [...node.children.values()];
  return (
    <li>
      <div className="wtap-tree__row" style={{ paddingLeft: `${depth * 0.95 + 0.35}rem` }}>
        <Glyph name={node.isFile ? 'file' : 'folder'} className="wtap-tree__icon" />
        <span className="wtap-tree__name">{node.name}</span>
        {node.isFile && node.size > 0 && <span className="wtap-tree__size">{formatBytes(node.size)}</span>}
      </div>
      {children.length > 0 && (
        <ul className="wtap-tree__list">
          {children.map((child) => (
            <TreeItem key={child.path} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

function IssueIcon({ severity }: { severity: string }) {
  return (
    <span className={`wtap-issue__icon wtap-issue__icon--${severity}`}>
      <Glyph name={severity === 'error' ? 'close' : severity === 'warning' ? 'alert' : 'info'} />
    </span>
  );
}

export function AnalysisReport({
  analysis,
  projectName,
  projectSize,
  analyzing,
  onEntryChange,
  onChooseAnother,
}: {
  analysis: StudioAnalysis;
  projectName: string;
  projectSize: number;
  analyzing: boolean;
  onEntryChange: (entry: string) => void;
  onChooseAnother: () => void;
}) {
  const warnings = analysis.issues.filter((issue) => issue.severity === 'warning').length;
  const errors = analysis.issues.filter((issue) => issue.severity === 'error').length;
  const infoCount = analysis.issues.filter((issue) => issue.severity === 'info').length;
  const tree = buildTree(analysis.files);
  const resolvedReferences = analysis.totalFiles;
  const categories: Array<{ key: keyof StudioAnalysis['counts']; label: string }> = [
    { key: 'html', label: 'HTML' },
    { key: 'css', label: 'CSS' },
    { key: 'js', label: 'JavaScript' },
    { key: 'images', label: 'Images' },
    { key: 'fonts', label: 'Fonts' },
    { key: 'audio', label: 'Audio' },
    { key: 'video', label: 'Video' },
    { key: 'data', label: 'Data' },
    { key: 'other', label: 'Other' },
  ];

  return (
    <section className="wtap-panel wtap-analysis" aria-labelledby="wtap-analysis-title">
      <header className="wtap-panel__head">
        <div>
          <p className="kicker">Project analysis</p>
          <h2 id="wtap-analysis-title" className="wtap-panel__title">
            {projectName}
          </h2>
          <p className="wtap-panel__sub">
            {formatBytes(projectSize)} archive · {analysis.totalFiles} files extracted ·{' '}
            {analysis.offlineReady ? 'runs fully offline' : `${analysis.externalDomains.length} external domain${analysis.externalDomains.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <div className="wtap-analysis__actions">
          {analyzing && (
            <span className="wtap-inline-status" aria-live="polite">
              <span className="wtap-spinner" aria-hidden="true" /> Re-analyzing…
            </span>
          )}
          <button type="button" className="button button--outline button--small" onClick={onChooseAnother}>
            <Glyph name="back" /> Choose another ZIP
          </button>
        </div>
      </header>

      <div className="wtap-analysis__stats">
        <div className={`wtap-stat ${analysis.ok ? 'wtap-stat--good' : 'wtap-stat--bad'}`}>
          <span className="wtap-stat__icon">
            <Glyph name={analysis.ok ? 'check' : 'close'} />
          </span>
          <div>
            <strong>{analysis.ok ? 'Ready to build' : 'Fix errors first'}</strong>
            <span>{analysis.ok ? 'Entry point and project structure look valid' : 'The worker will reject this project until errors are fixed'}</span>
          </div>
        </div>
        <div className={`wtap-stat ${warnings > 0 ? 'wtap-stat--warn' : 'wtap-stat--good'}`}>
          <span className="wtap-stat__icon">
            <Glyph name={warnings > 0 ? 'alert' : 'check'} />
          </span>
          <div>
            <strong>{warnings} warning{warnings === 1 ? '' : 's'}</strong>
            <span>Warnings never block the build, but check them before shipping</span>
          </div>
        </div>
        <div className={`wtap-stat ${errors > 0 ? 'wtap-stat--bad' : 'wtap-stat--good'}`}>
          <span className="wtap-stat__icon">
            <Glyph name={errors > 0 ? 'close' : 'check'} />
          </span>
          <div>
            <strong>{errors} error{errors === 1 ? '' : 's'}</strong>
            <span>{errors > 0 ? 'Fix these by updating your ZIP' : 'No blocking compatibility errors'}</span>
          </div>
        </div>
      </div>

      <div className="wtap-analysis__grid">
        <div className="wtap-analysis__block">
          <div className="wtap-block-head">
            <h3>Main HTML entry point</h3>
            <span className="wtap-pill">{analysis.entryPoints.length} HTML file{analysis.entryPoints.length === 1 ? '' : 's'}</span>
          </div>
          {analysis.entryPoints.length > 1 ? (
            <>
              <div className="field">
                <label htmlFor="wtap-entry-select">Open this HTML file on launch</label>
                <select
                  id="wtap-entry-select"
                  value={analysis.selectedEntry}
                  onChange={(event) => onEntryChange(event.target.value)}
                  disabled={analyzing}
                >
                  {analysis.entryPoints.map((entry) => (
                    <option key={entry} value={entry}>
                      {entry}
                    </option>
                  ))}
                </select>
              </div>
              <p className="field__hint">
                Recommended: <code>{analysis.recommendedEntry}</code>. Switching re-checks local resources for the selected page.
              </p>
            </>
          ) : (
            <div className="wtap-entry-card">
              <Glyph name="code" />
              <div>
                <strong>{analysis.selectedEntry}</strong>
                <span>Detected automatically as the app entry point</span>
              </div>
              <span className="wtap-pill wtap-pill--good">Auto-detected</span>
            </div>
          )}

          <div className="wtap-block-head">
            <h3>Assets detected</h3>
            <span className="wtap-pill">{formatBytes(analysis.totalBytes)} uncompressed</span>
          </div>
          <div className="wtap-chips">
            {categories
              .filter((category) => analysis.counts[category.key] > 0)
              .map((category) => (
                <span className="wtap-chip" key={category.key}>
                  {category.label} <strong>{analysis.counts[category.key]}</strong>
                </span>
              ))}
            <span className="wtap-chip">
              Total <strong>{analysis.totalFiles}</strong>
            </span>
          </div>

          {analysis.missingResources.length > 0 && (
            <>
              <div className="wtap-block-head">
                <h3>Missing local resources</h3>
                <span className="wtap-pill wtap-pill--warn">{analysis.missingResources.length}</span>
              </div>
              <ul className="wtap-missing">
                {analysis.missingResources.slice(0, 12).map((item) => (
                  <li key={`${item.file}-${item.reference}`}>
                    <code>{item.reference}</code>
                    <span>referenced in {item.file}</span>
                  </li>
                ))}
                {analysis.missingResources.length > 12 && (
                  <li className="wtap-missing__more">+{analysis.missingResources.length - 12} more missing references</li>
                )}
              </ul>
            </>
          )}

          {analysis.externalDomains.length > 0 && (
            <>
              <div className="wtap-block-head">
                <h3>External dependencies &amp; URLs</h3>
                <span className="wtap-pill wtap-pill--warn">{analysis.externalDomains.length} domain{analysis.externalDomains.length === 1 ? '' : 's'}</span>
              </div>
              <div className="wtap-chips">
                {analysis.externalDomains.slice(0, 16).map((domain) => (
                  <span className="wtap-chip wtap-chip--external" key={domain}>
                    {domain}
                  </span>
                ))}
                {analysis.externalDomains.length > 16 && (
                  <span className="wtap-chip">+{analysis.externalDomains.length - 16} more</span>
                )}
              </div>
              <p className="field__hint">
                External resources are requested at runtime. Turn on Internet permission in the configuration below if this
                project needs them.
              </p>
            </>
          )}
        </div>

        <div className="wtap-analysis__block">
          <div className="wtap-block-head">
            <h3>Project structure</h3>
            <span className="wtap-pill">
              {analysis.totalFiles} file{analysis.totalFiles === 1 ? '' : 's'}
            </span>
          </div>
          <div className="wtap-tree" role="tree" aria-label="Extracted project structure">
            <ul className="wtap-tree__list">
              {tree.map((node) => (
                <TreeItem key={node.path} node={node} depth={0} />
              ))}
            </ul>
          </div>
          {analysis.filesTruncated && (
            <p className="field__hint">Showing the first {analysis.files.length} files for a compact preview.</p>
          )}
        </div>
      </div>

      <div className="wtap-analysis__block">
        <div className="wtap-block-head">
          <h3>Compatibility report</h3>
          <span className="wtap-pill">
            {warnings} warning{warnings === 1 ? '' : 's'} · {infoCount} note{infoCount === 1 ? '' : 's'} · {errors} error{errors === 1 ? '' : 's'}
          </span>
        </div>
        {analysis.issues.length === 0 ? (
          <div className="wtap-empty wtap-empty--good">
            <Glyph name="check" />
            <div>
              <strong>No compatibility issues detected.</strong>
              <span>
                Local links resolved, no unsupported browser APIs were found and the project can run offline.
              </span>
            </div>
          </div>
        ) : (
          <ul className="wtap-issues">
            {analysis.issues.map((issue, index) => (
              <li key={`${issue.code}-${issue.file ?? ''}-${index}`} className={`wtap-issue wtap-issue--${issue.severity}`}>
                <IssueIcon severity={issue.severity} />
                <div>
                  <strong>{issue.title}</strong>
                  <p>{issue.detail}</p>
                  {issue.file && <span className="wtap-issue__file">{issue.file}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="wtap-footnote">
          Your files are never executed on the MeowPack website or API. Analysis runs on this device and again inside the
          isolated build worker. {resolvedReferences > 0 ? `${resolvedReferences} project files were inspected.` : ''}
        </p>
      </div>
    </section>
  );
}
