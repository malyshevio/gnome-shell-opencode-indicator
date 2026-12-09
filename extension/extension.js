import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

export default class OpenCodeLimitsExtension extends Extension {
    enable() {
        const log = this.getLogger ? this.getLogger() : console;

        this._indicator = new PanelMenu.Button(0.0, 'OpenCode Limits', false);
        this._indicator.add_child(new St.Icon({
            icon_name: 'utilities-system-monitor-symbolic',
            style_class: 'system-status-icon',
        }));

        const row = new PopupMenu.PopupBaseMenuItem({reactive: false});
        row.add_child(new St.Label({text: 'OpenCode Go limits (demo data)'}));
        this._indicator.menu.addMenuItem(row);

        this._indicator.menu.addAction('Preferences', () => this.openPreferences());

        Main.panel.addToStatusArea(this.uuid, this._indicator);

        log.log(`${this.uuid}: enabled`);
    }

    disable() {
        // must stay synchronous: async disable() throws on Shell 51
        const log = this.getLogger ? this.getLogger() : console;

        this._indicator.destroy();
        this._indicator = null;

        log.log(`${this.uuid}: disabled`);
    }
}
