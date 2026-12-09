import Adw from 'gi://Adw';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class OpenCodeLimitsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const page = new Adw.PreferencesPage();

        const group = new Adw.PreferencesGroup({
            title: 'OpenCode Limits',
        });

        const placeholder = new Adw.ActionRow({
            title: 'Settings arrive in S6',
        });
        group.add(placeholder);

        page.add(group);
        window.add(page);
    }
}
