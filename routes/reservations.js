var express = require('express');
var router = express.Router();
let { checkLogin } = require('../utils/authHandler.js');
let reservationController = require('../controllers/reservations');
let cartModel = require('../schemas/cart');
const { default: mongoose } = require('mongoose');

// GET all reservations of user
router.get('/', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        let reservations = await reservationController.GetAllReservations(userId);
        
        if (!reservations) {
            return res.send({
                message: "No reservation found",
                data: null
            });
        }
        
        res.send({
            message: "Get reservations successfully",
            data: reservations
        });
    } catch (error) {
        res.status(500).send({
            message: "Error getting reservations",
            error: error.message
        });
    }
});

// GET one reservation by ID
router.get('/:id', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        let reservationId = req.params.id;
        
        let reservation = await reservationController.GetReservationById(reservationId, userId);
        
        if (!reservation) {
            return res.status(404).send({
                message: "Reservation not found",
                data: null
            });
        }
        
        res.send({
            message: "Get reservation successfully",
            data: reservation
        });
    } catch (error) {
        res.status(500).send({
            message: "Error getting reservation",
            error: error.message
        });
    }
});

// POST reserve a cart (all items in cart)
router.post('/reserveACart', checkLogin, async function (req, res, next) {
    let session = await mongoose.startSession();
    await session.startTransaction();
    
    try {
        let userId = req.userId;
        
        // Reserve cart items
        let reservation = await reservationController.ReserveCart(userId, session);
        
        await session.commitTransaction();
        session.endSession();
        
        res.send({
            message: "Cart reserved successfully",
            data: reservation
        });
    } catch (error) {
        await session.abortTransaction();
        session.endSession();
        
        res.status(400).send({
            message: "Error reserving cart",
            error: error.message
        });
    }
});

// POST reserve specific items
router.post('/reserveItems', checkLogin, async function (req, res, next) {
    let session = await mongoose.startSession();
    await session.startTransaction();
    
    try {
        let userId = req.userId;
        let items = req.body; // Expected: [{ product: "id", quantity: 5 }, ...]
        
        // Validation
        if (!items || !Array.isArray(items) || items.length === 0) {
            throw new Error('Items must be a non-empty array with product and quantity');
        }
        
        for (let item of items) {
            if (!item.product || !item.quantity || item.quantity <= 0) {
                throw new Error('Each item must have product ID and positive quantity');
            }
        }
        
        // Create/update reservation with items
        let reservation = await reservationController.CreateOrUpdateReservation(
            userId,
            items,
            session
        );
        
        await session.commitTransaction();
        session.endSession();
        
        res.send({
            message: "Items reserved successfully",
            data: reservation
        });
    } catch (error) {
        await session.abortTransaction();
        session.endSession();
        
        res.status(400).send({
            message: "Error reserving items",
            error: error.message
        });
    }
});

// POST cancel reservation (NOT in transaction - simpler operation)
router.post('/cancelReserve', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        let { reservationId } = req.body;
        
        if (!reservationId) {
            return res.status(400).send({
                message: "reservationId is required"
            });
        }
        
        let reservation = await reservationController.CancelReservation(reservationId, userId);
        
        res.send({
            message: "Reservation cancelled successfully",
            data: reservation
        });
    } catch (error) {
        res.status(400).send({
            message: "Error cancelling reservation",
            error: error.message
        });
    }
});

module.exports = router;
