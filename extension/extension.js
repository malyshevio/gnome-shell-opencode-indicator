import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const TRACK_WIDTH_EM = 10;

// Static demo values; replaced by live API data in a later milestone.
const DEMO_LIMITS = [
    {title: '5-hour', remaining: 0.70},
    {title: 'Weekly', remaining: 0.40},
    {title: 'Monthly', remaining: 0.95},
];

function fillWidthStyle(fraction) {
    const em = (fraction * TRACK_WIDTH_EM).toFixed(1).replace(/\.0$/, '');
    return `width: ${em}em`;
}

export default class OpenCodeLimitsExtension extends Extension {
    enable() {
        const log = this.getLogger ? this.getLogger() : console;

        this._indicator = new PanelMenu.Button(0.0, 'OpenCode Limits', false);
        this._indicator.add_child(new St.Icon({
            icon_name: 'utilities-system-monitor-symbolic',
            style_class: 'system-status-icon',
        }));

        this._indicator._barFills = [];
        for (const limit of DEMO_LIMITS) {
            const row = new PopupMenu.PopupBaseMenuItem({reactive: false});
            row.add_child(new St.Label({text: limit.title}));

            const track = new St.Bin({style_class: 'opencode-limits-bar-track'});
            const fill = new St.Bin({
                style_class: 'opencode-limits-bar-fill',
                style: fillWidthStyle(limit.remaining),
                x_expand: true,
                x_align: Clutter.ActorAlign.START,
                y_expand: true,
                y_align: Clutter.ActorAlign.FILL,
            });
            track.set_child(fill);
            row.add_child(track);

            row.add_child(new St.Label({
                text: `${Math.round(limit.remaining * 100)}% left`,
            }));

            this._indicator.menu.addMenuItem(row);
            this._indicator._barFills.push(fill);
        }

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
