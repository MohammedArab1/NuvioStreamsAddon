const express = require('express');
const path = require('path');
const addonAuth = require('../../../utils/addonAuth');

function createConfigureRouter() {
    const router = express.Router();

    router.get('*configure', (req, res) => {
        const configurePage = addonAuth.isAuthEnabled() ? 'configure.html' : 'index.html';
        res.sendFile(path.join(__dirname, '..', '..', '..', 'public', configurePage));
    });

    return router;
}

module.exports = {
    createConfigureRouter
};
