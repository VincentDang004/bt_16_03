let reservationModel = require('../schemas/reservations');
let inventoryModel = require('../schemas/inventories');
let cartModel = require('../schemas/cart');
let productModel = require('../schemas/products');

module.exports = {
    // Get all reservations of a user
    GetAllReservations: async function (userId) {
        try {
            let reservations = await reservationModel.findOne({
                user: userId
            }).populate({
                path: 'items.product',
                model: 'product'
            });
            return reservations;
        } catch (error) {
            throw error;
        }
    },

    // Get one reservation by ID
    GetReservationById: async function (reservationId, userId) {
        try {
            let reservation = await reservationModel.findOne({
                _id: reservationId,
                user: userId
            }).populate({
                path: 'items.product',
                model: 'product'
            });
            return reservation;
        } catch (error) {
            throw error;
        }
    },

    // Create or update reservation with items
    CreateOrUpdateReservation: async function (userId, items, session) {
        try {
            // Get product details and calculate totals
            let itemsWithPrices = [];
            let totalAmount = 0;

            for (let item of items) {
                let product = await productModel.findById(item.product).session(session);
                if (!product) {
                    throw new Error(`Product ${item.product} not found`);
                }

                let subtotal = product.price * item.quantity;
                itemsWithPrices.push({
                    product: item.product,
                    quantity: item.quantity,
                    price: product.price,
                    subtotal: subtotal
                });
                totalAmount += subtotal;

                // Update inventory - increment reserved count
                await inventoryModel.findOneAndUpdate(
                    { product: item.product },
                    { $inc: { reserved: item.quantity } },
                    { session }
                );
            }

            // Find existing reservation or create new one
            let reservation = await reservationModel.findOne({
                user: userId
            }).session(session);

            if (reservation) {
                // Add items to existing reservation
                for (let newItem of itemsWithPrices) {
                    let existingIndex = reservation.items.findIndex(
                        e => e.product.toString() === newItem.product.toString()
                    );

                    if (existingIndex >= 0) {
                        // Update existing item
                        let oldQty = reservation.items[existingIndex].quantity;
                        let qtyDiff = newItem.quantity - oldQty;
                        
                        reservation.items[existingIndex].quantity = newItem.quantity;
                        reservation.items[existingIndex].subtotal = newItem.subtotal;
                        
                        // Adjust inventory for the difference
                        if (qtyDiff !== 0) {
                            await inventoryModel.findOneAndUpdate(
                                { product: newItem.product },
                                { $inc: { reserved: qtyDiff } },
                                { session }
                            );
                        }
                    } else {
                        // Add new item
                        reservation.items.push(newItem);
                    }
                }
                reservation.totalAmount += totalAmount;
            } else {
                // Create new reservation
                let expiredDate = new Date();
                expiredDate.setDate(expiredDate.getDate() + 7); // 7 days from now

                reservation = new reservationModel({
                    user: userId,
                    items: itemsWithPrices,
                    totalAmount: totalAmount,
                    status: 'actived',
                    ExpiredAt: expiredDate
                });
            }

            await reservation.save({ session });
            return reservation;
        } catch (error) {
            throw error;
        }
    },

    // Reserve items from cart
    ReserveCart: async function (userId, session) {
        try {
            let cart = await cartModel.findOne({ user: userId }).session(session);
            
            if (!cart || cart.items.length === 0) {
                throw new Error('Cart is empty');
            }

            // Convert cart items to reservation format
            let cartItems = cart.items.map(item => ({
                product: item.product,
                quantity: item.quantity
            }));

            // Create/update reservation
            let reservation = await this.CreateOrUpdateReservation(userId, cartItems, session);

            // Clear cart after successful reservation
            cart.items = [];
            await cart.save({ session });

            return reservation;
        } catch (error) {
            throw error;
        }
    },

    // Cancel reservation
    CancelReservation: async function (reservationId, userId) {
        try {
            let reservation = await reservationModel.findOne({
                _id: reservationId,
                user: userId
            });

            if (!reservation) {
                throw new Error('Reservation not found');
            }

            if (reservation.status === 'cancelled') {
                throw new Error('Reservation is already cancelled');
            }

            // Release reserved items back to inventory
            for (let item of reservation.items) {
                await inventoryModel.findOneAndUpdate(
                    { product: item.product },
                    { $inc: { reserved: -item.quantity } }
                );
            }

            // Update reservation status
            reservation.status = 'cancelled';
            await reservation.save();

            return reservation;
        } catch (error) {
            throw error;
        }
    }
};
