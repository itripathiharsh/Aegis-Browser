import React, { useEffect, useRef, useState } from 'react';
import {
  FIRST_LAUNCH_DISCLOSURES,
  PRIVACY_CONTACT_EMAIL,
  PRIVACY_POLICY_VERSION,
} from '../legal/legalContent';

export interface OptionalConsentChoices {
  saveHistory: boolean;
  showRecommendations: boolean;
  autoSyncFilters: boolean;
  autoCheckUpdates: boolean;
  allowPublicDnsFallback: boolean;
}

interface FirstLaunchConsentModalProps {
  isPolicyUpdate: boolean;
  onOpenPrivacyPolicy: () => void;
  onAcknowledge: (choices: OptionalConsentChoices) => void;
}

export const FirstLaunchConsentModal: React.FC<FirstLaunchConsentModalProps> = ({
  isPolicyUpdate,
  onOpenPrivacyPolicy,
  onAcknowledge,
}) => {
  // Optional processing defaults strictly OFF until explicitly enabled by the user
  const [saveHistoryAndShortcuts, setSaveHistoryAndShortcuts] = useState(false);
  const [autoSyncFilters, setAutoSyncFilters] = useState(false);
  const [autoCheckUpdates, setAutoCheckUpdates] = useState(false);
  const [allowPublicDnsFallback, setAllowPublicDnsFallback] = useState(false);
  const acknowledgeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    acknowledgeBtnRef.current?.focus();
  }, []);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-launch-privacy-title"
    >
      <div className="legal-modal consent-modal">
        <div className="drawer-header">
          <div>
            <div className="version-badge" style={{ marginBottom: '0.4rem' }}>
              {isPolicyUpdate ? 'Updated Privacy Policy' : 'First-Launch Privacy Notice'} ·{' '}
              {PRIVACY_POLICY_VERSION}
            </div>
            <h2 id="first-launch-privacy-title" className="drawer-title">
              {isPolicyUpdate
                ? 'Please Review Updated Privacy Terms'
                : 'Your Privacy in Nivrok Browser'}
            </h2>
          </div>
        </div>

        <div
          className="legal-doc-scroll consent-scroll"
          tabIndex={0}
          data-dpad-scroll="true"
          aria-label="Privacy disclosure details"
        >
          <p className="legal-doc-paragraph" style={{ marginBottom: '0.6rem' }}>
            Before browsing, please review how Nivrok handles data on your device and when external
            connections happen. Optional features below stay off unless you choose to enable them.
          </p>

          <div className="panel-card" style={{ marginBottom: '0.75rem' }}>
            {FIRST_LAUNCH_DISCLOSURES.map((item) => (
              <div key={item.label} className="consent-disclosure-item">
                <div className="row-title">{item.label}</div>
                <div className="row-meta">{item.detail}</div>
              </div>
            ))}
          </div>

          <div className="panel-card">
            <div className="row-title">Optional Preferences (Separate Consent — All Off by Default)</div>
            <div className="row-meta" style={{ marginBottom: '0.35rem' }}>
              You can browse privately with all optional features disabled, or enable any you want.
              Change anytime in Settings.
            </div>

            <div className="toggle-row">
              <div>
                <div className="row-title">Save Browsing History &amp; Shortcuts Locally</div>
                <div className="row-meta">
                  Store recent visits and top shortcuts only on this device (excluding Incognito tabs)
                </div>
              </div>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Consent to Save Browsing History and Shortcuts Locally"
                aria-pressed={saveHistoryAndShortcuts}
                onClick={() => setSaveHistoryAndShortcuts((v) => !v)}
              />
            </div>

            <div className="toggle-row">
              <div>
                <div className="row-title">Automatic Daily Ad-Filter Updates</div>
                <div className="row-meta">
                  Download public filter list updates from GitHub/jsDelivr (bundled rules work offline)
                </div>
              </div>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Consent to Automatic Daily Ad-Filter Updates"
                aria-pressed={autoSyncFilters}
                onClick={() => setAutoSyncFilters((v) => !v)}
              />
            </div>

            <div className="toggle-row">
              <div>
                <div className="row-title">Automatic Release Update Checks</div>
                <div className="row-meta">
                  Contact GitHub (nivrokforall/nivrok-releases) to check for newer app releases
                </div>
              </div>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Consent to Automatic Release Update Checks"
                aria-pressed={autoCheckUpdates}
                onClick={() => setAutoCheckUpdates((v) => !v)}
              />
            </div>

            <div className="toggle-row">
              <div>
                <div className="row-title">Public DNS Latency Fallback</div>
                <div className="row-meta">
                  Use 1.1.1.1 / 8.8.8.8 / 9.9.9.9 only when router DNS stalls (&gt;220 ms)
                </div>
              </div>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Consent to Public DNS Latency Fallback"
                aria-pressed={allowPublicDnsFallback}
                onClick={() => setAllowPublicDnsFallback((v) => !v)}
              />
            </div>
          </div>

          <div className="row-meta" style={{ marginTop: '0.55rem' }}>
            Questions or privacy requests: <strong>{PRIVACY_CONTACT_EMAIL}</strong>
          </div>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={onOpenPrivacyPolicy}
          >
            Read Privacy Policy
          </button>
          <button
            ref={acknowledgeBtnRef}
            type="button"
            className="primary-btn"
            onClick={() =>
              onAcknowledge({
                saveHistory: saveHistoryAndShortcuts,
                showRecommendations: saveHistoryAndShortcuts,
                autoSyncFilters,
                autoCheckUpdates,
                allowPublicDnsFallback,
              })
            }
          >
            Continue / Acknowledge
          </button>
        </div>
      </div>
    </div>
  );
};
