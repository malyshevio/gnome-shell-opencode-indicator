import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

export default class OpenCodeLimitsExtension extends Extension {
    enable() {
        const log = this.getLogger ? this.getLogger() : console;
        log.log(`${this.uuid}: enabled`);
    }

    disable() {
        // must stay synchronous: async disable() throws on Shell 51
        const log = this.getLogger ? this.getLogger() : console;
        log.log(`${this.uuid}: disabled`);
    }
}
