/*eslint-env jest*/

// The in-memory adapter is made for Node; jsdom leaves this global out.
global.setImmediate = require('timers').setImmediate;

let PouchDB = require('pouchdb-core');
PouchDB.plugin(require('pouchdb-adapter-memory'));
PouchDB.preferredAdapters = PouchDB.preferredAdapters.reverse();
module.exports = { default: PouchDB };
