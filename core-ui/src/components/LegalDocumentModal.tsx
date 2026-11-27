import React, { useEffect, useRef, useState } from 'react';
import {
  LEGAL_DOCUMENTS,
  PRIVACY_CONTACT_EMAIL,
  type LegalDocId,
} from '../legal/legalContent';

interface LegalDocumentModalProps {
  initialDoc: LegalDocId;
  onOpenOnlineUrl: (url: string) => void;
  onCopyEmail?: (email: string) => void;
  onClose: () => void;
}

const DOC_ORDER: LegalDocId[] = ['privacy', 'terms', 'transparency', 'security'];

export const LegalDocumentModal: React.FC<LegalDocumentModalProps> = ({
  initialDoc,
  onOpenOnlineUrl,
  onCopyEmail,
  onClose,
}) => {
  const [activeDoc, setActiveDoc] = useState<LegalDocId>(initialDoc);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveDoc(initialDoc);
  }, [initialDoc]);

  useEffect(() => {
    scrollBodyRef.current?.scrollTo({ top: 0 });
  }, [activeDoc]);

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  const doc = LEGAL_DOCUMENTS[activeDoc];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="legal-modal">
        <div className="drawer-header">
          <div>
            <h2 id="legal-modal-title" className="drawer-title">
              {doc.title}
            </h2>
            <div className="row-meta">
              {doc.subtitle} · Updated {doc.updated}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="secondary-btn"
            onClick={onClose}
          >
            Back / Close
          </button>
        </div>

        <div className="legal-tabs-row" role="tablist" aria-label="Legal & Privacy documents">
          {DOC_ORDER.map((id) => {
            const item = LEGAL_DOCUMENTS[id];
            const selected = activeDoc === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-pressed={selected}
                className="chip-btn"
                onClick={() => setActiveDoc(id)}
              >
                {item.tabLabel}
              </button>
            );
          })}
        </div>

        <div
          ref={scrollBodyRef}
          className="legal-doc-scroll"
          tabIndex={0}
          data-dpad-scroll="true"
          aria-label={`${doc.title} content`}
        >
          {doc.sections.map((section) => (
            <section key={section.heading} className="legal-doc-section">
              <h3 className="legal-doc-heading">{section.heading}</h3>
              {section.paragraphs.map((p, idx) => (
                <p key={idx} className="legal-doc-paragraph">
                  {p}
                </p>
              ))}
              {section.bullets && section.bullets.length > 0 && (
                <ul className="legal-doc-list">
                  {section.bullets.map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        <div className="legal-modal-footer">
          <div className="legal-contact-line">
            <span className="row-meta">
              Privacy &amp; Security Contact: <strong>{PRIVACY_CONTACT_EMAIL}</strong>
              {copiedNotice ? ' (Copied)' : ''}
            </span>
            {onCopyEmail && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  onCopyEmail(PRIVACY_CONTACT_EMAIL);
                  setCopiedNotice(true);
                  window.setTimeout(() => setCopiedNotice(false), 2000);
                }}
              >
                Copy Email
              </button>
            )}
          </div>
          <div className="modal-actions" style={{ borderTop: 0, paddingTop: 0 }}>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => onOpenOnlineUrl(doc.onlineUrl)}
            >
              Open Online Version
            </button>
            <button type="button" className="primary-btn" onClick={onClose}>
              Done Reading
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
