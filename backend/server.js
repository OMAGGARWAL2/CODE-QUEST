const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const app = require('./app');

const port = Number(process.env.API_PORT) || 4000;
const server = app.listen(port, () => {
    console.log(`CodeQuest API listening on port ${port}`);
});

server.on('error', (error) => {
    console.error('CodeQuest API failed to start:', error);
    process.exitCode = 1;
});
