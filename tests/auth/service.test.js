'use strict';
const { memoryStore } = require('../../firebase/functions/lib/store-memory.js');
require('./service-cases.js')('메모리', async () => memoryStore());
