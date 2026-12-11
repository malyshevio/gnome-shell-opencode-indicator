// Copyright (C) 2026 Ilya Malyshev
// SPDX-License-Identifier: GPL-3.0-or-later

// Preferences window (GTK4/libadwaita): the signed-in account row, the manual
// API key, the polling interval and the display mode switch.
//
// The sign-in flow runs HERE, not in the shell (sprint-003 design decision 2):
// the prefs process requests the device code, opens the browser and polls, then
// persists the session through lib/oauth.js's GSettings store (access token
// last, the commit marker). The shell only reacts to the changed:: signal.
//
// Security: no logging statements in this file, and no token, device code or
// response body ever reaches a widget. The running flow contributes only display
// material (its approval URL and the manual user code). Sign-out revocation is
// best-effort; the local wipe is unconditional (design decision 5).

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {UsageClient} from './lib/client.js';
import {makeGsettingsTokenStore, TokenManager} from './lib/oauth.js';
import {
    ACCOUNT_PHASE,
    ACCOUNT_STRINGS,
    SignInFlow,
    accountUiModel,
} from './lib/signin.js';

export default class OpenCodeLimitsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage();

        // --- OpenCode account (above the manual key: a signed-in session
        // outranks every auto-detected source) --------------------------------
        const accountGroup = new Adw.PreferencesGroup({
            title: ACCOUNT_STRINGS.groupTitle,
        });
        const accountRow = new Adw.ActionRow({
            title: ACCOUNT_STRINGS.rowTitle,
        });
        // Adw.ButtonRow is libadwaita >= 1.6 and GNOME 45 ships 1.4, so the
        // actions are plain suffix buttons of the state row (portable widgets).
        const signInButton = new Gtk.Button({
            label: ACCOUNT_STRINGS.signInLabel,
            valign: Gtk.Align.CENTER,
        });
        signInButton.add_css_class('suggested-action');
        const signOutButton = new Gtk.Button({
            label: ACCOUNT_STRINGS.signOutLabel,
            valign: Gtk.Align.CENTER,
        });
        accountRow.add_suffix(signInButton);
        accountRow.add_suffix(signOutButton);
        accountGroup.add(accountRow);
        page.add(accountGroup);

        const keyGroup = new Adw.PreferencesGroup({
            title: 'API key',
            description: 'Paste an API key from the OpenCode Console.',
        });
        const keyRow = new Adw.PasswordEntryRow({
            title: 'API key',
        });
        settings.bind('api-key', keyRow, 'text', Gio.SettingsBindFlags.DEFAULT);
        keyGroup.add(keyRow);

        const autoDetectRow = new Adw.SwitchRow({
            title: 'Auto-detect API key',
            subtitle: 'Only used when no API key is set manually and no OpenCode account is signed in.',
        });
        settings.bind('key-auto-detect', autoDetectRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        keyGroup.add(autoDetectRow);

        const pollingGroup = new Adw.PreferencesGroup({
            title: 'Polling',
        });
        const intervalRow = new Adw.SpinRow({
            adjustment: new Gtk.Adjustment({
                value: 300,
                lower: 60,
                upper: 3600,
                step_increment: 60,
            }),
            digits: 0,
            title: 'Polling interval (seconds)',
            subtitle: 'Minimum 60 seconds (1 minute). Changes take effect immediately.',
        });
        settings.bind('polling-interval', intervalRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        pollingGroup.add(intervalRow);

        const displayGroup = new Adw.PreferencesGroup({
            title: 'Display',
        });
        const showConsumptionRow = new Adw.SwitchRow({
            title: 'Show consumption',
        });
        settings.bind('show-consumption', showConsumptionRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        displayGroup.add(showConsumptionRow);

        page.add(keyGroup);
        page.add(pollingGroup);
        page.add(displayGroup);
        window.add(page);

        // --- account state + flow wiring -------------------------------------
        // One session store for the three typed keys; the same factory the
        // shell-side manager can use. Sign-in persists through it, sign-out
        // wipes through it (both orders are the store's contract).
        const store = makeGsettingsTokenStore(settings);
        const client = new UsageClient();
        const tokenManager = new TokenManager({
            ...store,
            postJson: (url, body, opts) => client.postJson(url, body, opts),
        });

        let flow = null;          // running SignInFlow, null when idle
        let waiting = null;       // last onWaiting payload of that flow
        let failure = null;       // ACCOUNT_PHASE.FAILED/TIMEOUT of the last attempt
        let signingOut = false;
        let closed = false;
        let refreshChangedId = null;

        // The plan derives the signed-in state from the refresh token: it is
        // the one key that is present exactly while a session exists.
        const isSignedIn = () => {
            try {
                return settings.get_string('oauth-refresh-token') !== '';
            } catch {
                return false;
            }
        };

        const render = () => {
            // Precedence: a running flow owns the row (its waiting payload, or
            // the plain "starting" state before the device-code answer), then
            // the last failure (sticky until the next click, per the plan),
            // then the session on disk.
            let state;
            if (flow !== null) {
                state = waiting !== null
                    ? {phase: ACCOUNT_PHASE.WAITING, ...waiting}
                    : {phase: ACCOUNT_PHASE.SIGNED_OUT, running: true};
            } else if (failure !== null) {
                state = {phase: failure};
            } else {
                state = {
                    phase: isSignedIn()
                        ? ACCOUNT_PHASE.SIGNED_IN
                        : ACCOUNT_PHASE.SIGNED_OUT,
                };
            }

            const model = accountUiModel(state);
            // Adw.ActionRow has one subtitle slot; the plan's hint line is
            // rendered as its second line (an empty hint adds nothing).
            accountRow.subtitle = model.hint !== ''
                ? `${model.subtitle}\n${model.hint}`
                : model.subtitle;
            signInButton.visible = model.signInVisible;
            signInButton.sensitive = model.signInSensitive;
            signOutButton.visible = model.signOutVisible;
        };

        signInButton.connect('clicked', () => {
            if (flow !== null)
                return;
            failure = null;
            waiting = null;

            // Production defaults for everything but the HTTP client and the
            // waiting callback: the flow opens the browser itself and owns its
            // timers/cancellable.
            const current = new SignInFlow({
                postJson: (url, body, opts) => client.postJson(url, body, opts),
                onWaiting: payload => {
                    waiting = payload;
                    if (flow === current)
                        render();
                },
            });
            flow = current;
            render();

            current.run().then(result => {
                if (flow === current) {
                    flow = null;
                    waiting = null;
                }
                // A cancelled flow means the window is closing: the process is
                // going away, so nothing is updated and nothing is written.
                if (result.kind === 'cancelled')
                    return;
                if (closed)
                    return;

                if (result.kind === 'ok') {
                    // The store writes expiry → refresh → access last.
                    store.setTokens(result.tokens);
                    failure = null;
                } else if (result.kind === 'timeout') {
                    failure = ACCOUNT_PHASE.TIMEOUT;
                } else {
                    failure = ACCOUNT_PHASE.FAILED;
                }
                render();
            }).catch(() => {
                // run() only rejects on a programming error (a concurrent run).
                if (flow === current) {
                    flow = null;
                    waiting = null;
                }
                if (closed)
                    return;
                failure = ACCOUNT_PHASE.FAILED;
                render();
            });
        });

        signOutButton.connect('clicked', () => {
            if (signingOut)
                return;
            signingOut = true;
            signOutButton.sensitive = false;

            // Best-effort revocation, unconditional wipe (design decision 5);
            // the row returns to signed-out whether or not the server answered.
            tokenManager.revokeAndWipe().then(() => {
                signingOut = false;
                if (closed)
                    return;
                signOutButton.sensitive = true;
                failure = null;
                render();
            }, () => {
                signingOut = false;
                if (closed)
                    return;
                signOutButton.sensitive = true;
                failure = null;
                render();
            });
        });

        // A session change made outside this dialog (the shell wiping an
        // invalid session; a sign-in/sign-out from another prefs window)
        // re-derives the idle row. It never overrides a running flow.
        refreshChangedId = settings.connect('changed::oauth-refresh-token', () => {
            if (flow === null && !closed)
                render();
        });

        // Window close: cancel the flow (its poll timer and in-flight request
        // are torn down; the pending device code expires server-side), drop the
        // settings handler and destroy the HTTP client. Synchronous — the
        // process may exit right after this handler returns.
        window.connect('close-request', () => {
            closed = true;
            if (flow !== null) {
                flow.cancel();
                flow = null;
            }
            waiting = null;
            if (refreshChangedId !== null) {
                settings.disconnect(refreshChangedId);
                refreshChangedId = null;
            }
            client.destroy();
            return false;   // let the window close
        });

        render();
    }
}
