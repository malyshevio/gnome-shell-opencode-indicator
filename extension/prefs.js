import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class OpenCodeLimitsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage();

        const keyGroup = new Adw.PreferencesGroup({
            title: 'API key',
            description: 'Paste an API key from the OpenCode Console.',
        });
        const keyRow = new Adw.PasswordEntryRow({
            title: 'API Key',
        });
        settings.bind('api-key', keyRow, 'text', Gio.SettingsBindFlags.DEFAULT);
        keyGroup.add(keyRow);

        const autoDetectRow = new Adw.SwitchRow({
            title: 'Auto-detect API key',
            subtitle: 'Use a key from a local OpenCode installation when no key is set manually.',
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
            subtitle: 'Minimum 60 seconds (1 minute). Takes effect in a later milestone.',
        });
        settings.bind('polling-interval', intervalRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        pollingGroup.add(intervalRow);

        page.add(keyGroup);
        page.add(pollingGroup);
        window.add(page);
    }
}
