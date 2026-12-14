const express = require('express');
const asyncHandler = require('../middleware/async-handler');
const authenticate = require('../middleware/authenticate');

const router = express.Router();
const collections = new Set([
    'course',
    'course_snapshot',
    'course_progress',
    'batch',
    'exam',
    'exam_attempt',
    'interview',
    'interview_attempt',
    'chat_group',
    'chat_message',
    'resume',
    'university',
    'job_posting',
    'job_application',
    'dsa_problem',
    'recruiter_post',
    'published_result',
    'circular',
    'question_pool',
    'official_application',
    'student_profile',
    'student_invite',
    'student_progress',
    'testpad_exam',
    'testpad_attempt',
    'testpad_course',
    'testpad_course_progress',
    'kv_store'
]);
const universallyVisibleCollections = new Set([
    'course',
    'course_snapshot',
    'university',
    'job_posting',
    'dsa_problem',
    'recruiter_post',
    'published_result',
    'circular',
    'exam',
    'interview',
    'testpad_exam',
    'testpad_course'
]);

function isValidData(data) {
    return data !== null &&
        typeof data === 'object' &&
        !Array.isArray(data);
}

// Bootstrap: fetch all readable records across collections (or filtered list) in one request
router.get('/bootstrap/all', authenticate, asyncHandler(async (req, res) => {
    const requested = typeof req.query.collections === 'string' && req.query.collections.trim()
        ? req.query.collections.split(',').map((c) => c.trim()).filter((c) => collections.has(c))
        : Array.from(collections);

    if (requested.length === 0) {
        return res.json({ records: [] });
    }

    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 1000, 1), 2000);
    const { data, error } = await req.supabase
        .from('cloud_records')
        .select('record_id, collection, owner_id, visibility, data, created_at, updated_at')
        .in('collection', requested)
        .order('updated_at', { ascending: false })
        .range(0, limit - 1);

    if (error) {
        throw error;
    }

    return res.json({ records: data || [] });
}));

router.get('/:collection', authenticate, asyncHandler(async (req, res) => {
    const { collection } = req.params;
    if (!collections.has(collection)) {
        return res.status(404).json({ error: 'Unknown record collection.' });
    }

    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 200, 1), 1000);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);
    let query = req.supabase
        .from('cloud_records')
        .select('record_id, collection, owner_id, visibility, data, created_at, updated_at')
        .eq('collection', collection)
        .order('updated_at', { ascending: false })
        .range(offset, offset + limit - 1);

    if (req.query.visibility === 'universal') {
        if (!universallyVisibleCollections.has(collection)) {
            return res.status(400).json({ error: 'Universal visibility is not available for this collection.' });
        }
        query = query.eq('visibility', 'universal');
    }

    const { data, error } = await query;
    if (error) {
        throw error;
    }

    return res.json({ records: data });
}));

// Bulk upsert records for a collection (used for importing browser data & syncing arrays)
router.put('/:collection/bulk', authenticate, asyncHandler(async (req, res) => {
    const { collection } = req.params;
    if (!collections.has(collection)) {
        return res.status(404).json({ error: 'Unknown record collection.' });
    }

    const items = Array.isArray(req.body && req.body.records) ? req.body.records : null;
    if (!items || items.length === 0) {
        return res.json({ records: [] });
    }
    if (items.length > 500) {
        return res.status(400).json({ error: 'Bulk upsert is limited to 500 records per request.' });
    }

    const rows = [];
    for (const item of items) {
        const recordId = String((item && item.recordId) || '').trim();
        const visibility = (item && item.visibility) || 'private';
        const data = item && item.data;

        if (!recordId || recordId.length > 160) {
            return res.status(400).json({ error: 'Each record must have a recordId between 1 and 160 characters.' });
        }
        if (!isValidData(data)) {
            return res.status(400).json({ error: 'Each record data must be a JSON object.' });
        }
        if (!['private', 'universal'].includes(visibility) ||
            (visibility === 'universal' && !universallyVisibleCollections.has(collection))) {
            return res.status(400).json({ error: `Visibility "${visibility}" is not available for ${collection}.` });
        }

        rows.push({
            owner_id: req.user.id,
            collection,
            record_id: recordId,
            visibility,
            data
        });
    }

    const { data: saved, error } = await req.supabase
        .from('cloud_records')
        .upsert(rows, { onConflict: 'owner_id,collection,record_id' })
        .select('record_id, collection, owner_id, visibility, data, created_at, updated_at');

    if (error) {
        throw error;
    }

    return res.json({ records: saved || [] });
}));

router.put('/:collection/:recordId', authenticate, asyncHandler(async (req, res) => {
    const { collection, recordId } = req.params;
    const { data, visibility = 'private' } = req.body || {};

    if (!collections.has(collection)) {
        return res.status(404).json({ error: 'Unknown record collection.' });
    }
    if (recordId.length > 160) {
        return res.status(400).json({ error: 'Record ID must be 160 characters or fewer.' });
    }
    if (!isValidData(data)) {
        return res.status(400).json({ error: 'Record data must be a JSON object.' });
    }
    if (!['private', 'universal'].includes(visibility) ||
        (visibility === 'universal' && !universallyVisibleCollections.has(collection))) {
        return res.status(400).json({ error: 'That visibility is not available for this collection.' });
    }

    const { data: record, error } = await req.supabase
        .from('cloud_records')
        .upsert({
            owner_id: req.user.id,
            collection,
            record_id: recordId,
            visibility,
            data
        }, { onConflict: 'owner_id,collection,record_id' })
        .select('record_id, collection, owner_id, visibility, data, created_at, updated_at')
        .single();

    if (error) {
        throw error;
    }

    return res.json({ record });
}));

router.delete('/:collection/:recordId', authenticate, asyncHandler(async (req, res) => {
    const { collection, recordId } = req.params;
    if (!collections.has(collection)) {
        return res.status(404).json({ error: 'Unknown record collection.' });
    }

    const { error } = await req.supabase
        .from('cloud_records')
        .delete()
        .eq('owner_id', req.user.id)
        .eq('collection', collection)
        .eq('record_id', recordId);

    if (error) {
        throw error;
    }

    return res.status(204).end();
}));

module.exports = router;
