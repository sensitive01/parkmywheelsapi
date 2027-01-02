const mongoose = require("mongoose");
const Booking = require("../../../models/bookingSchema");
const vendorModel = require("../../../models/venderSchema");
const Settlement = require("../../../models/settlementSchema");
const axios = require('axios');
const userModel = require("../../../models/userModel");
const moment = require("moment");
const admin = require("../../../config/firebaseAdmin"); // Use the singleton
const Notification = require("../../../models/notificationschema"); // Adjust the path as necessary
const { v4: uuidv4 } = require('uuid');
const qs = require("qs");
const Parkingcharges = require("../../../models/chargesSchema");
const Vehicle = require("../../../models/vehicleModel");
const User = require("../../../models/userModel");
const chatboxSchema = require("../../../models/chatbox");
const advNotification = require("../../../models/meetingSchema");
const VendorHelpSupport = require("../../../models/userhelp");
const bankApprovalSchema = require("../../../models/bankdetailsSchema");
const Gstfee = require("../../../models/gstfeeschema"); // Adjust path as per your project
const BookingTransaction = require("../../../models/bookingtransactionSechma");
const { uploadImage } = require("../../../config/cloudinary");
const ValetDriver = require("../../../models/valetDriverSchema");

// 📌 Parse "DD-MM-YYYY" string safely
function parseDDMMYYYY(dateStr) {
  if (!dateStr) return null;

  // Match DD-MM-YYYY
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dateStr);
  if (match) {
    const [_, day, month, year] = match;
    return new Date(`${year}-${month}-${day}`); // ✅ JS accepts YYYY-MM-DD
  }

  // Fallback: try letting JS parse it
  return new Date(dateStr);
}

// 📌 Format date to DD-MM-YYYY string
function formatToDDMMYYYY(dateStr) {
  if (!dateStr) {
    // Use current date in India timezone
    const nowInIndia = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    const [datePart] = nowInIndia.split(", ");
    const [d, m, y] = datePart.split("/");
    return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
  }

  // If already in DD-MM-YYYY format, return as is
  if (/^\d{2}-\d{2}-\d{4}$/.test(dateStr)) {
    return dateStr;
  }

  // Try to parse and format
  try {
    const date = parseDDMMYYYY(dateStr);
    if (date && !isNaN(date.getTime())) {
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = date.getFullYear();
      return `${day}-${month}-${year}`;
    }
  } catch (e) {
    // Fallback to current date
  }

  // Final fallback to current date
  const nowInIndia = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  const [datePart] = nowInIndia.split(", ");
  const [d, m, y] = datePart.split("/");
  return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
}

// 📌 Helper function to find charges by type pattern (not by chargeid)
function findChargeByType(charges, category, chargeType) {
  if (!charges || !Array.isArray(charges)) return null;

  const categoryCharges = charges.filter(c => c.category === category);

  // Find by type pattern matching
  const typePatterns = {
    hourly: /^(0\s+to|hourly)/i,
    fullday: /(full\s+day|24\s+hours?|fullday)/i,
    monthly: /monthly/i,
    additional: /additional/i
  };

  const pattern = typePatterns[chargeType];
  if (!pattern) return null;

  return categoryCharges.find(c => pattern.test(c.type || "")) || null;
}

// 📌 Helper function to extract all charge amounts from charges array
function extractChargeAmounts(parkingCharges) {
  const amounts = {
    cartemp: "",
    biketemp: "",
    otherstemp: "",
    carfullday: "",
    bikefullday: "",
    othersfullday: "",
    carmonthly: "",
    bikemonthly: "",
    othersmonthly: ""
  };

  if (!parkingCharges || !parkingCharges.charges || !Array.isArray(parkingCharges.charges)) {
    return amounts;
  }

  // Find hourly charges (first charge that starts with "0 to" or contains "hour")
  const carHourly = findChargeByType(parkingCharges.charges, "Car", "hourly") ||
    parkingCharges.charges.find(c => c.category === "Car" && /^(0\s+to|hourly)/i.test(c.type || ""));
  const bikeHourly = findChargeByType(parkingCharges.charges, "Bike", "hourly") ||
    parkingCharges.charges.find(c => c.category === "Bike" && /^(0\s+to|hourly)/i.test(c.type || ""));
  const othersHourly = findChargeByType(parkingCharges.charges, "Others", "hourly") ||
    parkingCharges.charges.find(c => c.category === "Others" && /^(0\s+to|hourly)/i.test(c.type || ""));

  // Find full day charges
  const carFullDay = findChargeByType(parkingCharges.charges, "Car", "fullday") ||
    parkingCharges.charges.find(c => c.category === "Car" && /(full\s+day|24\s+hours?|fullday)/i.test(c.type || ""));
  const bikeFullDay = findChargeByType(parkingCharges.charges, "Bike", "fullday") ||
    parkingCharges.charges.find(c => c.category === "Bike" && /(full\s+day|24\s+hours?|fullday)/i.test(c.type || ""));
  const othersFullDay = findChargeByType(parkingCharges.charges, "Others", "fullday") ||
    parkingCharges.charges.find(c => c.category === "Others" && /(full\s+day|24\s+hours?|fullday)/i.test(c.type || ""));

  // Find monthly charges
  const carMonthly = findChargeByType(parkingCharges.charges, "Car", "monthly") ||
    parkingCharges.charges.find(c => c.category === "Car" && /monthly/i.test(c.type || ""));
  const bikeMonthly = findChargeByType(parkingCharges.charges, "Bike", "monthly") ||
    parkingCharges.charges.find(c => c.category === "Bike" && /monthly/i.test(c.type || ""));
  const othersMonthly = findChargeByType(parkingCharges.charges, "Others", "monthly") ||
    parkingCharges.charges.find(c => c.category === "Others" && /monthly/i.test(c.type || ""));

  amounts.cartemp = carHourly?.amount?.toString() || "";
  amounts.biketemp = bikeHourly?.amount?.toString() || "";
  amounts.otherstemp = othersHourly?.amount?.toString() || "";
  amounts.carfullday = carFullDay?.amount?.toString() || "";
  amounts.bikefullday = bikeFullDay?.amount?.toString() || "";
  amounts.othersfullday = othersFullDay?.amount?.toString() || "";
  amounts.carmonthly = carMonthly?.amount?.toString() || "";
  amounts.bikemonthly = bikeMonthly?.amount?.toString() || "";
  amounts.othersmonthly = othersMonthly?.amount?.toString() || "";

  return amounts;
}

// Normalize vehicle number for comparison (remove spaces, convert to uppercase)
const normalizeVehicleNumber = (vehicleNumber) => {
  if (!vehicleNumber) return '';
  return vehicleNumber.toString().replace(/\s+/g, '').toUpperCase().trim();
};

/** True when `sts` is a subscription (legacy value or granular weekly/monthly). */
const isSubscriptionSts = (sts) => {
  const s = (sts || "").toLowerCase();
  return s === "subscription" || s === "weekly" || s === "15day" || s === "monthly";
};

/** True when `sts` is an hourly fixed-duration booking (12hr, 24hr, 48hr, 72hr). */
const isHourlySts = (sts) => {
  const s = (sts || "").toLowerCase();
  return ["12hr", "24hr", "48hr", "72hr"].includes(s);
};

/** True when booking is a pass or subscription (caps should strictly apply to Instant Parking only) */
const isPassOrSubscriptionBooking = (data) => {
  if (!data) return false;
  const sts = (data.sts || "").toString().toLowerCase().trim();
  const bookType = (data.bookType || "").toString().toLowerCase().trim();
  const subType = (data.subsctiptiontype || "").toString().trim();

  if (subType !== "") return true;
  if (["subscription", "weekly", "15day", "monthly"].includes(sts)) return true;
  if (/^\d+hr$/i.test(sts)) return true;
  if (["weekly", "monthly", "subscription", "12 hours", "24 hours", "48 hours", "72 hours", "fullday", "full day", "pass"].includes(bookType)) {
    return true;
  }
  return false;
};

// 📌 Apply maximum parking fee cap based on vehicle type and vendor settings
const applyMaxCap = (amount, vehicleType, vendor) => {
  if (!vendor) return amount;
  const numAmount = parseFloat(amount) || 0;
  const vType = (vehicleType || '').toLowerCase();
  let maxCap = 0;
  if (vType.includes('bike')) {
    maxCap = parseFloat(vendor.maxBikeAmount) || 0;
  } else if (vType.includes('car')) {
    maxCap = parseFloat(vendor.maxCarAmount) || 0;
  } else {
    maxCap = parseFloat(vendor.maxOthersAmount) || 0;
  }
  if (maxCap > 0 && numAmount > maxCap) {
    return maxCap;
  }
  return numAmount;
};

// Check for existing bookings with same vehicle number and date (across all vendors)
const checkExistingBooking = async (vehicleNumber, parkingDate, vendorId, currentSts) => {
  try {
    // Normalize the vehicle number for comparison
    const normalizedVehicleNumber = normalizeVehicleNumber(vehicleNumber);

    if (!normalizedVehicleNumber) {
      return { exists: false };
    }

    // Build regex to match space-insensitive and case-insensitive vehicle number directly in MongoDB query
    const chars = normalizedVehicleNumber.split("").map(char => {
      return char.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + "\\s*";
    }).join("");
    const targetVehicleRegex = new RegExp("^\\s*" + chars + "$", "i");

    // STEP 1: Query MongoDB directly using status AND vehicleNumber regex (utilizing indexes)
    const vehicleBookings = await Booking.find({
      status: {
        $regex: /^(pending|approved|parked)$/i  // Case-insensitive regex for status
      },
      vehicleNumber: targetVehicleRegex
    });

    if (!vehicleBookings || vehicleBookings.length === 0) {
      return { exists: false };
    }

    // STEP 3: Check if vehicle is PARKED on any date (excluding subscription bookings)
    const parkedBookings = vehicleBookings.filter(booking => {
      const status = (booking.status || "").toLowerCase();
      const isParked = status === "parked";
      const isSubscription = isSubscriptionSts(booking.sts);
      return isParked && !isSubscription; // Only non-subscription parked bookings
    });

    if (parkedBookings.length > 0) {
      const parkedBooking = parkedBookings[0];
      const vendorName = parkedBooking.vendorName || 'the vendor';
      const parkingDate = parkedBooking.parkingDate || 'a previous date';
      // (debug log removed)
      return {
        exists: true,
        message: `This vehicle is already parked on ${parkingDate} with ${vendorName}. Please exit the vehicle first before creating a new booking.`
      };
    }

    // STEP 4: If parkingDate is provided, check for bookings on the same date
    if (parkingDate) {
      const bookingsOnSameDate = vehicleBookings.filter(booking => {
        return booking.parkingDate === parkingDate;
      });

      if (bookingsOnSameDate.length > 0) {
        // STEP 5: Check status and subscription logic for same-date bookings
        const existingBooking = bookingsOnSameDate[0]; // Take the first matching booking
        const existingStatus = (existingBooking.status || "").toLowerCase();
        const vendorName = existingBooking.vendorName || 'the vendor';

        // (debug log removed)

        // First check: If existing booking has status PENDING, APPROVED, or PARKED, block it
        if (existingStatus === "pending" || existingStatus === "approved" || existingStatus === "parked") {
          // Check subscription logic - only allow if at least one booking is subscription
          const existingIsSubscription = isSubscriptionSts(existingBooking.sts);
          const newIsSubscription = isSubscriptionSts(currentSts);

          // If neither is subscription, block the booking
          if (!existingIsSubscription && !newIsSubscription) {
            // (debug log removed)

            // Generate status-specific error messages
            let errorMessage = '';
            if (existingStatus === "parked") {
              errorMessage = `This vehicle is already parked on ${parkingDate} with ${vendorName}. Please exit the vehicle first before creating a new booking.`;
            } else if (existingStatus === "approved") {
              errorMessage = `This vehicle is already booked for this date (Status: APPROVED) with ${vendorName}`;
            } else if (existingStatus === "pending") {
              errorMessage = `This vehicle is already booked for this date (Status: PENDING) with ${vendorName}`;
            } else {
              errorMessage = `This vehicle is already booked for this date (Status: ${existingBooking.status.toUpperCase()}) with ${vendorName}`;
            }

            return {
              exists: true,
              message: errorMessage
            };
          }

          // If at least one is subscription, allow the booking
        }
      }
    }

    return { exists: false };

  } catch (error) {
    console.error("Error checking existing booking:", error);
    // On error, allow booking to proceed (fail open)
    return { exists: false };
  }
};

// Check duplicate booking endpoint - for real-time validation
exports.checkDuplicateBooking = async (req, res) => {
  try {
    const { vehicleNumber, parkingDate, sts } = req.query;

    if (!vehicleNumber) {
      return res.status(400).json({
        message: "Vehicle number is required",
        isDuplicate: false
      });
    }

    // parkingDate is optional - if not provided, we'll still check for PARKED status on any date
    const bookingCheck = await checkExistingBooking(vehicleNumber, parkingDate || null, null, sts);

    if (bookingCheck.exists) {
      return res.status(200).json({
        isDuplicate: true,
        message: bookingCheck.message,
        error: "DUPLICATE_BOOKING"
      });
    }

    return res.status(200).json({
      isDuplicate: false,
      message: "Vehicle is available for booking"
    });
  } catch (error) {
    console.error("Error in checkDuplicateBooking:", error);
    return res.status(500).json({
      message: "Error checking duplicate booking",
      isDuplicate: false
    });
  }
};

exports.createBooking = async (req, res) => {
  try {
    const {
      userid,
      vendorId,
      vendorName,
      amount,
      hour,
      personName,
      mobileNumber,
      vehicleType,
      carType,
      vehicleNumber,
      bookingDate,
      bookingTime,
      parkingDate,
      parkingTime,
      tenditivecheckout,
      subsctiptiontype,
      status,
      sts,
      exitvehicledate,
      exitvehicletime,
      approvedDate = null,
      approvedTime = null,
      parkedDate = null,
      parkedTime = null,
      bookType,
      invoice,
      paymentMode,
    } = req.body;

    // (debug log removed)

    // Check available slots
    const vendorData = await vendorModel.findOne(
      { _id: vendorId },
      { parkingEntries: 1, fcmTokens: 1, platformfee: 1, customerplatformfee: 1, spaceid: 1, subscription: 1, subscriptionleft: 1, trial: 1, trialstartdate: 1, maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1 }
    );

    if (!vendorData) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Subscription check: block booking if vendor subscription is expired or stopped
    let isSubscriptionActive =
      (vendorData.subscription === "true" || vendorData.subscription === true) &&
      parseInt(vendorData.subscriptionleft || 0, 10) > 0;

    // Allow booking if vendor is in valid trial period
    if (!isSubscriptionActive && vendorData.trialstartdate && vendorData.trial === "false") {
      const trialStart = new Date(vendorData.trialstartdate);
      const diffDays = Math.floor((new Date() - trialStart) / (1000 * 60 * 60 * 24));
      if (diffDays < 30) {
        isSubscriptionActive = true;
      }
    }

    if (!isSubscriptionActive) {
      return res.status(400).json({
        message: "Vendor subscription has expired. Bookings cannot be made at this time.",
      });
    }

    // Check if subscription booking with spaceid - skip notifications if true
    const isSubscriptionWithSpaceid = isSubscriptionSts(sts) && vendorData.spaceid;

    const parkingEntries = vendorData.parkingEntries.reduce((acc, entry) => {
      const type = entry.type.trim();
      acc[type] = parseInt(entry.count) || 0;
      return acc;
    }, {});

    const totalAvailableSlots = {
      Cars: parkingEntries["Cars"] || 0,
      Bikes: parkingEntries["Bikes"] || 0,
      Others: parkingEntries["Others"] || 0,
    };

    const aggregationResult = await Booking.aggregate([
      { $match: { vendorId: vendorId, status: { $in: ["PENDING", "PARKED", "Parked", "APPROVED", "Approved"] } } },
      { $group: { _id: "$vehicleType", count: { $sum: 1 } } },
    ]);

    let bookedSlots = { Cars: 0, Bikes: 0, Others: 0 };
    aggregationResult.forEach(({ _id, count }) => {
      if (_id === "Car") bookedSlots.Cars = count;
      else if (_id === "Bike") bookedSlots.Bikes = count;
      else bookedSlots.Others = count;
    });

    const availableSlots = {
      Cars: totalAvailableSlots.Cars - bookedSlots.Cars,
      Bikes: totalAvailableSlots.Bikes - bookedSlots.Bikes,
      Others: totalAvailableSlots.Others - bookedSlots.Others,
    };

    if (vehicleType === "Car" && availableSlots.Cars <= 0)
      return res.status(400).json({ message: "No available slots for Cars" });
    if (vehicleType === "Bike" && availableSlots.Bikes <= 0)
      return res.status(400).json({ message: "No available slots for Bikes" });
    if (vehicleType === "Others" && availableSlots.Others <= 0)
      return res.status(400).json({ message: "No available slots for Others" });

    // Check for existing booking with same vehicle and date
    if (vehicleNumber && parkingDate) {
      const bookingCheck = await checkExistingBooking(vehicleNumber, parkingDate, vendorId, sts);
      if (bookingCheck.exists) {
        return res.status(400).json({
          message: bookingCheck.message,
          error: "DUPLICATE_BOOKING"
        });
      }
    }

    // Fetch GST and Handling Fee
    const gstFeeData = await Gstfee.findOne({});
    if (!gstFeeData) {
      return res.status(400).json({ message: "GST and handling fee data not found" });
    }

    // Financial calculations (Max cap strictly applicable to instant parking only)
    const rawBookingAmount = parseFloat(amount) || 0;
    const isPass = isPassOrSubscriptionBooking({ sts, bookType, subsctiptiontype });
    const bookingAmount = !isPass ? applyMaxCap(rawBookingAmount, vehicleType, vendorData) : rawBookingAmount;
    const gstPercentage = parseFloat(gstFeeData.gst) || 0;
    const gstAmount = (bookingAmount * gstPercentage) / 100;
    const handlingFee = parseFloat(gstFeeData.handlingfee) || 0;
    const totalAmount = (bookingAmount + gstAmount + handlingFee).toFixed(2);

    // Platform fee calculation: use platformfee if userid exists, otherwise use customerplatformfee
    let platformFeePercentage = 0;
    if (userid) {
      platformFeePercentage = parseFloat(vendorData.customerplatformfee) || 0;
    } else {
      platformFeePercentage = parseFloat(vendorData.platformfee) || 0;
    }
    const platformFee = (parseFloat(totalAmount) * platformFeePercentage) / 100;
    const releaseFee = platformFee.toFixed(2);
    const receivableAmount = (parseFloat(totalAmount) - platformFee).toFixed(2);
    const payableAmount = receivableAmount;

    const otp = Math.floor(100000 + Math.random() * 900000);

    let subscriptionEndDate = null;
    if (isSubscriptionSts(sts) && parkingDate) {
      const date = parseDDMMYYYY(parkingDate);
      if (date && !isNaN(date.getTime())) {
        const sl = (sts || "").toLowerCase();
        const addDays = sl === "weekly" ? 7 : sl === "15day" ? 15 : 30;
        date.setDate(date.getDate() + addDays);
        subscriptionEndDate = date.toISOString().split("T")[0];
      }
    } else if (isHourlySts(sts) && (bookingDate || parkingDate)) {
      // Calculate hourly expiry based on booking/parking date and time
      const startDate = parseDDMMYYYY(bookingDate || parkingDate);
      if (startDate && !isNaN(startDate.getTime())) {
        const startTimeStr = bookingTime || parkingTime;
        if (startTimeStr) {
          const timeMatch = startTimeStr.match(/^(\d{1,2}):(\d{2})\s+(AM|PM)$/i);
          if (timeMatch) {
            let [_, hours, minutes, ampm] = timeMatch;
            hours = parseInt(hours);
            minutes = parseInt(minutes);
            if (ampm.toUpperCase() === "PM" && hours !== 12) hours += 12;
            if (ampm.toUpperCase() === "AM" && hours === 12) hours = 0;
            startDate.setHours(hours, minutes, 0, 0);
          }
        }

        const sl = (sts || "").toLowerCase();
        const addHours = parseInt(sl); // "12hr" -> 12
        if (!isNaN(addHours)) {
          startDate.setHours(startDate.getHours() + addHours);
          subscriptionEndDate = startDate.toISOString(); // Store full precision for hourly
        }
      }
    }

    // Fetch charges based on vendorId at booking time
    let chargesData = null;
    let vendorChargesData = null;
    let allChargesArray = []; // Store full charges array
    try {
      const parkingCharges = await Parkingcharges.findOne({ vendorid: vendorId });
      if (parkingCharges) {
        // Store the complete charges array
        if (parkingCharges.charges && Array.isArray(parkingCharges.charges)) {
          allChargesArray = parkingCharges.charges.map(charge => ({
            type: charge.type || "",
            amount: charge.amount || "",
            category: charge.category || "",
            chargeid: charge.chargeid || "",
            _id: charge._id?.toString() || ""
          }));
        }

        // Get the charge that matches the vehicle type (for the matching charge object)
        const matchingCharge = parkingCharges.charges?.find(
          (charge) => charge.category === vehicleType
        ) || parkingCharges.charges?.[0] || {};

        // Extract all charge amounts using helper function (finds by type, not chargeid)
        const chargeAmounts = extractChargeAmounts(parkingCharges);

        // IMPORTANT: Store the actual amounts extracted from charges array, not boolean flags
        chargesData = {
          type: matchingCharge.type || "",
          amount: matchingCharge.amount || "",
          fulldaybike: matchingCharge.fulldaybike || "",
          fulldayothers: matchingCharge.fulldayothers || "",
          category: matchingCharge.category || "",
          chargeid: matchingCharge.chargeid || "",
          // Get enable flags from parkingCharges root level
          carenable: parkingCharges.carenable?.toString() || "",
          bikeenable: parkingCharges.bikeenable?.toString() || "",
          othersenable: parkingCharges.othersenable?.toString() || "",
          // Store actual amounts extracted from charges array (by type matching)
          cartemp: chargeAmounts.cartemp,
          biketemp: chargeAmounts.biketemp,
          otherstemp: chargeAmounts.otherstemp,
          carfullday: chargeAmounts.carfullday,
          bikefullday: chargeAmounts.bikefullday,
          othersfullday: chargeAmounts.othersfullday,
          carmonthly: chargeAmounts.carmonthly,
          bikemonthly: chargeAmounts.bikemonthly,
          othersmonthly: chargeAmounts.othersmonthly,
          carweekly: parkingCharges.carweekly?.toString() || "",
          bikeweekly: parkingCharges.bikeweekly?.toString() || "",
          othersweekly: parkingCharges.othersweekly?.toString() || "",
          car15day: parkingCharges.car15day?.toString() || "",
          bike15day: parkingCharges.bike15day?.toString() || "",
          others15day: parkingCharges.others15day?.toString() || "",
          car12h: parkingCharges.car12h?.toString() || "",
          bike12h: parkingCharges.bike12h?.toString() || "",
          others12h: parkingCharges.others12h?.toString() || "",
          car48h: parkingCharges.car48h?.toString() || "",
          bike48h: parkingCharges.bike48h?.toString() || "",
          others48h: parkingCharges.others48h?.toString() || "",
          car72h: parkingCharges.car72h?.toString() || "",
          bike72h: parkingCharges.bike72h?.toString() || "",
          others72h: parkingCharges.others72h?.toString() || "",
        };

        vendorChargesData = {
          fulldaycar: parkingCharges.fulldaycar?.toString() || "",
          fulldaybike: parkingCharges.fulldaybike?.toString() || "",
          fulldayothers: parkingCharges.fulldayothers?.toString() || "",
          carenable: parkingCharges.carenable?.toString() || "",
          bikeenable: parkingCharges.bikeenable?.toString() || "",
          othersenable: parkingCharges.othersenable?.toString() || "",
          cartemp: parkingCharges.cartemp?.toString() || "",
          biketemp: parkingCharges.biketemp?.toString() || "",
          otherstemp: parkingCharges.otherstemp?.toString() || "",
          carfullday: parkingCharges.carfullday?.toString() || "",
          bikefullday: parkingCharges.bikefullday?.toString() || "",
          othersfullday: parkingCharges.othersfullday?.toString() || "",
          carmonthly: parkingCharges.carmonthly?.toString() || "",
          bikemonthly: parkingCharges.bikemonthly?.toString() || "",
          othersmonthly: parkingCharges.othersmonthly?.toString() || "",
          carweekly: parkingCharges.carweekly?.toString() || "",
          bikeweekly: parkingCharges.bikeweekly?.toString() || "",
          othersweekly: parkingCharges.othersweekly?.toString() || "",
          car15day: parkingCharges.car15day?.toString() || "",
          bike15day: parkingCharges.bike15day?.toString() || "",
          others15day: parkingCharges.others15day?.toString() || "",
          car12h: parkingCharges.car12h?.toString() || "",
          bike12h: parkingCharges.bike12h?.toString() || "",
          others12h: parkingCharges.others12h?.toString() || "",
          car48h: parkingCharges.car48h?.toString() || "",
          bike48h: parkingCharges.bike48h?.toString() || "",
          others48h: parkingCharges.others48h?.toString() || "",
          car72h: parkingCharges.car72h?.toString() || "",
          bike72h: parkingCharges.bike72h?.toString() || "",
          others72h: parkingCharges.others72h?.toString() || "",
        };
      }
    } catch (chargesError) {
      console.error("Error fetching charges for booking:", chargesError);
      // Continue with booking creation even if charges fetch fails
    }

    const newBooking = new Booking({
      userid,
      vendorId,
      vendorName,
      amount: bookingAmount.toFixed(2),
      totalamout: totalAmount,
      gstamout: gstAmount.toFixed(2),
      handlingfee: handlingFee.toFixed(2),
      releasefee: releaseFee,
      recievableamount: receivableAmount,
      payableamout: payableAmount,
      hour,
      invoice,
      personName,
      mobileNumber,
      vehicleType,
      carType,
      vehicleNumber,
      bookingDate,
      bookingTime,
      parkingDate,
      parkingTime,
      tenditivecheckout,
      subsctiptiontype,
      status,
      sts,
      otp,
      approvedDate,
      approvedTime,
      cancelledDate: null,
      cancelledTime: null,
      parkedDate,
      parkedTime,
      settlemtstatus: "pending",
      exitvehicledate,
      exitvehicletime,
      bookType,
      paymentMode: paymentMode || "",
      subsctiptionenddate: subscriptionEndDate,
      allCharges: allChargesArray, // Store full charges array
      charges: chargesData,
      vendorCharges: vendorChargesData,
    });

    await newBooking.save();

    // Log Activity
    const { logActivity } = require("../../../utils/activityLogger");
    await logActivity({
      req,
      actor: { userId: userid }, // Assuming user is the actor here
      actorType: "USER",
      action: "CREATE_BOOKING",
      resourceType: "BOOKING",
      resourceId: newBooking._id,
      details: {
        vehicleType,
        vehicleNumber,
        amount
      }
    });

    // Create BookingTransaction record at booking creation time - ONLY for Subscription bookings
    if (isSubscriptionSts(sts)) {
      try {
        const transactionDateString = formatToDDMMYYYY(bookingDate || parkingDate);

        const bookingTransaction = new BookingTransaction({
          bookingId: newBooking._id,
          vendorId: newBooking.vendorId,
          vendorName: newBooking.vendorName,
          userId: newBooking.userid,
          vehicleNumber: newBooking.vehicleNumber,
          vehicleType: newBooking.vehicleType,
          personName: newBooking.personName,
          mobileNumber: newBooking.mobileNumber,
          paymentMode: newBooking.paymentMode,
          // Transaction details
          bookingAmount: newBooking.amount,
          gstAmount: newBooking.gstamout,
          handlingFee: newBooking.handlingfee,
          totalAmount: newBooking.totalamout,
          platformFee: newBooking.releasefee,
          receivableAmount: newBooking.recievableamount,
          payableAmount: newBooking.payableamout,
          // Charges details
          charges: newBooking.charges,
          vendorCharges: newBooking.vendorCharges,
          allCharges: newBooking.allCharges || [],
          // Booking details
          bookingDate: newBooking.bookingDate,
          parkingDate: newBooking.parkingDate,
          exitDate: newBooking.exitvehicledate || null,
          bookingTime: newBooking.bookingTime,
          parkingTime: newBooking.parkingTime,
          exitTime: newBooking.exitvehicletime || null,
          // Booking type
          bookingType: newBooking.bookType,
          subscriptionType: newBooking.subsctiptiontype,
          subscriptionEndDate: newBooking.subsctiptionenddate,
          sts: newBooking.sts || null, // Store sts from booking
          // Transaction date
          transactionDateString: transactionDateString,
          status: 'active',
          invoiceId: newBooking.invoiceid,
          completedAt: null, // Not completed yet at booking creation
          settlemtstatus: 'pending'
        });

        await bookingTransaction.save();
        // (debug log removed)
      } catch (transactionErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error creating BookingTransaction at booking creation:`, transactionErr);
        // Don't fail the request if transaction creation fails, but log it
      }
    }

    // Feedback is now stored directly in the booking document (initialized with default values)
    // No need to create separate feedback entry

    // Skip all notifications if subscription booking with spaceid
    if (!isSubscriptionWithSpaceid) {
      // Vendor Notification
      const vendorNotification = new Notification({
        vendorId,
        userId: userid,
        bookingId: newBooking._id,
        title: "New Booking Received",
        message: `New booking received from ${personName} for ${parkingDate} at ${parkingTime}`,
        vehicleType,
        vehicleNumber,
        createdAt: new Date(),
        read: false,
        sts,
        bookingtype: bookType,
        otp: otp.toString(),
        vendorname: vendorName,
        parkingDate,
        parkingTime,
        bookingdate: bookingDate,
        schedule: `${parkingDate} ${parkingTime}`,
        notificationdtime: `${bookingDate} ${bookingTime}`,
        status,
      });

      await vendorNotification.save();

      // User Notification
      const userNotification = new Notification({
        vendorId,
        userId: userid,
        bookingId: newBooking._id,
        title: "Booking Confirmed",
        message: `Your booking with ${vendorName} has been successfully confirmed for ${parkingDate} at ${parkingTime}`,
        vehicleType,
        vehicleNumber,
        createdAt: new Date(),
        read: false,
        sts,
        bookingtype: bookType,
        otp: otp.toString(),
        vendorname: vendorName,
        parkingDate,
        parkingTime,
        bookingdate: bookingDate,
        notificationdtime: `${bookingDate} ${bookingTime}`,
        schedule: `${parkingDate} ${parkingTime}`,
        status,
      });

      await userNotification.save();

      // Check if this is user's first booking and send first-time booking notification
      try {
        const previousBookingCount = await Booking.countDocuments({ userid: userid });
        if (previousBookingCount === 1) {
          // This is the first booking (current booking is the only one)
          const firstTimeNotification = new Notification({
            vendorId,
            userId: userid,
            bookingId: newBooking._id,
            title: "First-time Booking",
            message: `You're all set! Congratulations on your 1st booking with parkmywheels @ ${vendorName}`,
            vehicleType,
            vehicleNumber,
            createdAt: new Date(),
            read: false,
            sts,
            bookingtype: bookType,
            vendorname: vendorName,
            parkingDate,
            parkingTime,
            bookingdate: bookingDate,
            notificationdtime: `${bookingDate} ${bookingTime}`,
            schedule: `${parkingDate} ${parkingTime}`,
            status,
          });
          await firstTimeNotification.save();
          // (debug log removed)

          // Send FCM notification for first-time booking
          const user = await userModel.findOne({ uuid: userid }, { userfcmTokens: 1 });
          if (user?.userfcmTokens?.length > 0) {
            const firstTimeFcmMessage = {
              notification: {
                title: "First-time Booking",
                body: `You're all set! Congratulations on your 1st booking with parkmywheels @ ${vendorName}`,
              },
              data: {
                bookingId: newBooking._id.toString(),
                vehicleType,
                type: "first_booking",
              },
              android: { notification: { sound: "default", priority: "high" } },
              apns: { payload: { aps: { sound: "default" } } },
            };
            const invalidTokens = [];
            for (const token of user.userfcmTokens) {
              try {
                await admin.messaging().send({ ...firstTimeFcmMessage, token });
              } catch (error) {
                if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                  invalidTokens.push(token);
                }
              }
            }
            if (invalidTokens.length > 0) {
              await userModel.updateOne(
                { uuid: userid },
                { $pull: { userfcmTokens: { $in: invalidTokens } } }
              );
            }
          }
        }
      } catch (firstTimeErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error sending first-time booking notification:`, firstTimeErr);
      }

      // Send GST Invoice Ready Notification for subscription bookings
      if (isSubscriptionSts(sts) && !isSubscriptionWithSpaceid) {
        try {
          await sendInvoiceReadyNotification(newBooking, newBooking._id);
        } catch (invoiceErr) {
          console.error(`[${new Date().toISOString()}] ❌ Error sending invoice notification after subscription booking creation:`, invoiceErr);
        }
      }

      // FCM Notifications
      const sendFcmNotification = async (tokens, messageTemplate, model, idField, idType = '_id') => {
        const invalidTokens = [];
        const promises = tokens.map(async (token) => {
          try {
            await admin.messaging().send({ ...messageTemplate, token });
          } catch (error) {
            if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
              invalidTokens.push(token);
            }
          }
        });
        await Promise.all(promises);
        if (invalidTokens.length > 0) {
          await model.updateOne(
            { [idType]: idField },
            { $pull: { fcmTokens: { $in: invalidTokens } } }
          );
        }
      };

      if (vendorData.fcmTokens?.length > 0) {
        const vendorFcmMessage = {
          notification: { title: "New Booking Received", body: `New booking from ${personName}` },
          android: { notification: { sound: "default", priority: "high" } },
          apns: { payload: { aps: { sound: "default" } } },
        };
        await sendFcmNotification(vendorData.fcmTokens, vendorFcmMessage, vendorModel, vendorId, '_id');
      }

      const user = await userModel.findOne({ uuid: userid }, { userfcmTokens: 1 });
      if (user?.userfcmTokens?.length > 0) {
        const userFcmMessage = {
          notification: { title: "Booking Confirmed", body: `Your booking with ${vendorName} is confirmed` },
          data: { bookingId: newBooking._id.toString(), vehicleType },
          android: { notification: { sound: "default", priority: "high" } },
          apns: { payload: { aps: { sound: "default" } } },
        };
        await sendFcmNotification(user.userfcmTokens, userFcmMessage, userModel, userid, 'uuid');
      }

      // --- Subscription SMS Handling ---
      if (mobileNumber && isSubscriptionSts(sts) && !isSubscriptionWithSpaceid) {
        let cleanedMobile = mobileNumber.replace(/[^0-9]/g, "");
        if (cleanedMobile.length === 10) {
          cleanedMobile = "91" + cleanedMobile;
        }

        // 1️⃣ First subscription SMS - REMOVED as requested
        // const smsText1 = `Dear ${personName}, ${hour || "30 days"} Parking subscription for ${vehicleNumber} from ${parkingDate} to ${newBooking.subsctiptionenddate || ""} at ${vendorName} is confirmed. Fees paid: ${amount}. View invoice on ParkMyWheels app.`;
        // const dltTemplateId1 = process.env.VISPL_TEMPLATE_ID_SUBSCRIPTION || "YOUR_SUBSCRIPTION_TEMPLATE_ID";
        // await sendSMS(cleanedMobile, smsText1, dltTemplateId1);

        // 2️⃣ Second subscription receipt SMS
        const smsText2 = `Dear ${personName}, your monthly parking subscription confirmed. Period ${parkingDate} to ${newBooking.subsctiptionenddate || ""} at location ${vendorName}. Fees paid ${amount}. Transaction ID ${newBooking.invoice}. Download invoice from ParkMyWheels app. Issued by ParkMyWheels-Smart Parking Made Easy.`;
        const dltTemplateId2 = process.env.VISPL_TEMPLATE_SUNRECEIPT || "1007109197298830403";
        await sendSMS(cleanedMobile, smsText2, dltTemplateId2);
      }
    } // End of notification skip block

    res.status(200).json({
      message: "Booking created successfully",
      bookingId: newBooking._id,
      booking: {
        invoice: newBooking.invoice,
        _id: newBooking._id,
        amount: newBooking.amount,
        totalamout: newBooking.totalamout,
        gstamout: newBooking.gstamout,
        handlingfee: newBooking.handlingfee,
        releasefee: newBooking.releasefee,
        recievableamount: newBooking.recievableamount,
        payableamout: newBooking.payableamout,
        subscriptionenddate: newBooking.subsctiptionenddate,
      },
      otp,
      bookType,
      sts,
    });
  } catch (error) {
    console.error("Error creating booking:", error);
    res.status(500).json({ error: error.message });
  }
};

// 📦 Common SMS sender
async function sendSMS(to, text, dltContentId) {
  const smsParams = {
    username: process.env.VISPL_USERNAME || "Vayusutha.trans",
    password: process.env.VISPL_PASSWORD || "pdizP",
    unicode: "false",
    from: process.env.VISPL_SENDER_ID || "PRMYWH",
    to,
    text,
    dltContentId,
  };

  try {
    const smsResponse = await axios.get("https://pgapi.vispl.in/fe/api/v1/send", {
      params: smsParams,
      paramsSerializer: (params) => qs.stringify(params, { encode: true }),
      headers: { "User-Agent": "Mozilla/5.0 (Node.js)" },
    });

    // (debug log removed)
  } catch (err) {
    console.error("📛 SMS sending error:", err.message || err);
  }
}

exports.machinecreatebooking = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object") {
      return res.status(400).json({ message: "Invalid request body. Send JSON or multipart form-data." });
    }
    const {
      userid,
      vendorId,
      vendorName,
      amount,
      discountAmount = "0",
      selectedMinChargeType = "",
      selectedMinChargeHours = 0,
      selectedMinChargeAmount = "0",
      hour,
      personName,
      mobileNumber,
      paymentType,
      paymentMode,
      vehicleType,
      carType,
      vehicleNumber,
      bookingDate,
      bookingTime,
      parkingDate,
      parkingTime,
      tenditivecheckout,
      subsctiptiontype,
      subsctiptionenddate,
      status,
      sts,
      exitvehicledate,
      exitvehicletime,
      approvedDate = null,
      approvedTime = null,
      parkedDate = null,
      parkedTime = null,
      bookType,
      isValet = false,
      valetCharge = "0",
      valetDriverId,
    } = req.body;

    // (debug log removed)

    // ✅ Check available slots before creating a booking
    const vendorData = await vendorModel.findOne(
      { _id: vendorId },
      { parkingEntries: 1, fcmTokens: 1, platformfee: 1, customerplatformfee: 1, maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1 }
    );

    if (!vendorData) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const parkingEntries = vendorData.parkingEntries.reduce((acc, entry) => {
      const type = entry.type.trim();
      acc[type] = parseInt(entry.count) || 0;
      return acc;
    }, {});

    const totalAvailableSlots = {
      Cars: parkingEntries["Cars"] || 0,
      Bikes: parkingEntries["Bikes"] || 0,
      Others: parkingEntries["Others"] || 0,
    };

    const aggregationResult = await Booking.aggregate([
      { $match: { vendorId: vendorId, status: { $in: ["PENDING", "PARKED", "Parked", "APPROVED", "Approved"] } } },
      { $group: { _id: "$vehicleType", count: { $sum: 1 } } },
    ]);

    let bookedSlots = { Cars: 0, Bikes: 0, Others: 0 };

    aggregationResult.forEach(({ _id, count }) => {
      if (_id === "Car") bookedSlots.Cars = count;
      else if (_id === "Bike") bookedSlots.Bikes = count;
      else bookedSlots.Others = count;
    });

    const availableSlots = {
      Cars: totalAvailableSlots.Cars - bookedSlots.Cars,
      Bikes: totalAvailableSlots.Bikes - bookedSlots.Bikes,
      Others: totalAvailableSlots.Others - bookedSlots.Others,
    };

    if (vehicleType === "Car" && availableSlots.Cars <= 0) {
      return res.status(400).json({ message: "No available slots for Cars" });
    } else if (vehicleType === "Bike" && availableSlots.Bikes <= 0) {
      return res.status(400).json({ message: "No available slots for Bikes" });
    } else if (vehicleType === "Others" && availableSlots.Others <= 0) {
      return res.status(400).json({ message: "No available slots for Others" });
    }


    // ✅ Initialize booking financials
    let bookingAmount = 0;
    let totalAmount = 0;
    let gstAmount = 0;
    let handlingFee = 0;
    let releaseFee = 0;
    let receivableAmount = 0;
    let payableAmount = 0;

    // ✅ Calculate amounts (Max cap strictly applicable to instant parking only)
    const isPass = isPassOrSubscriptionBooking({ sts, bookType, subsctiptiontype });
    const cappedRaw = !isPass ? applyMaxCap(parseFloat(amount) || 0, vehicleType, vendorData) : (parseFloat(amount) || 0);
    const roundedAmount = Math.ceil(cappedRaw);
    bookingAmount = roundedAmount.toFixed(2);
    totalAmount = bookingAmount;
    const parsedDiscount = Math.max(0, parseFloat(discountAmount) || 0);
    const savedDiscountAmount = parsedDiscount > 0 ? String(parsedDiscount) : "0";
    const parsedMinChargeHours = Math.max(0, parseInt(selectedMinChargeHours, 10) || 0);
    const parsedMinChargeAmt = Math.max(0, parseFloat(selectedMinChargeAmount) || 0);
    const savedMinChargeType = (selectedMinChargeType || "").toString().trim();
    const savedMinChargeAmount = parsedMinChargeAmt > 0 ? String(parsedMinChargeAmt) : "0";

    // (debug logs removed)

    // Platform fee calculation: use platformfee if userid exists, otherwise use customerplatformfee
    let platformFeePercentage = 0;
    if (userid) {
      platformFeePercentage = parseFloat(vendorData.customerplatformfee) || 0;
    } else {
      platformFeePercentage = parseFloat(vendorData.platformfee) || 0;
    }
    platformFeePercentage = Math.ceil(platformFeePercentage);
    // (debug log removed)

    const platformFee = (roundedAmount * platformFeePercentage) / 100;
    releaseFee = platformFee.toFixed(2);
    // (debug log removed)

    const receivable = roundedAmount - platformFee;
    receivableAmount = receivable.toFixed(2);
    // (debug log removed)
    payableAmount = receivableAmount;
    // (debug log removed)

    const otp = Math.floor(100000 + Math.random() * 900000);

    // ✅ Calculate subsctiptionenddate if it's an hourly booking
    let calculatedSubscriptionEndDate = subsctiptionenddate;
    if (isHourlySts(sts) && (bookingDate || parkingDate)) {
      const startDate = parseDDMMYYYY(bookingDate || parkingDate);
      if (startDate && !isNaN(startDate.getTime())) {
        const startTimeStr = bookingTime || parkingTime;
        if (startTimeStr) {
          const timeMatch = startTimeStr.match(/^(\d{1,2}):(\d{2})\s+(AM|PM)$/i);
          if (timeMatch) {
            let [_, hours, minutes, ampm] = timeMatch;
            hours = parseInt(hours);
            minutes = parseInt(minutes);
            if (ampm.toUpperCase() === "PM" && hours !== 12) hours += 12;
            if (ampm.toUpperCase() === "AM" && hours === 12) hours = 0;
            startDate.setHours(hours, minutes, 0, 0);
          }
        }

        const sl = (sts || "").toLowerCase();
        const addHours = parseInt(sl);
        if (!isNaN(addHours)) {
          startDate.setHours(startDate.getHours() + addHours);
          calculatedSubscriptionEndDate = startDate.toISOString();
        }
      }
    } else if (isSubscriptionSts(sts) && parkingDate && !calculatedSubscriptionEndDate) {
      // Fallback for daily subscriptions if end date is missing
      const date = parseDDMMYYYY(parkingDate);
      if (date && !isNaN(date.getTime())) {
        const sl = (sts || "").toLowerCase();
        const addDays = sl === "weekly" ? 7 : sl === "15day" ? 15 : 30;
        date.setDate(date.getDate() + addDays);
        calculatedSubscriptionEndDate = date.toISOString().split("T")[0];
      }
    }

    // Fetch charges based on vendorId at booking time
    let chargesData = null;
    let vendorChargesData = null;
    let allChargesArray = []; // Store full charges array
    try {
      const parkingCharges = await Parkingcharges.findOne({ vendorid: vendorId });
      if (parkingCharges) {
        // Store the complete charges array
        if (parkingCharges.charges && Array.isArray(parkingCharges.charges)) {
          allChargesArray = parkingCharges.charges.map(charge => ({
            type: charge.type || "",
            amount: charge.amount || "",
            category: charge.category || "",
            chargeid: charge.chargeid || "",
            _id: charge._id?.toString() || ""
          }));
        }

        // Get the charge that matches the vehicle type (for the matching charge object)
        const matchingCharge = parkingCharges.charges?.find(
          (charge) => charge.category === vehicleType
        ) || parkingCharges.charges?.[0] || {};

        // Extract all charge amounts using helper function (finds by type, not chargeid)
        const chargeAmounts = extractChargeAmounts(parkingCharges);

        // IMPORTANT: Store the actual amounts extracted from charges array, not boolean flags
        chargesData = {
          type: matchingCharge.type || "",
          amount: matchingCharge.amount || "",
          fulldaybike: matchingCharge.fulldaybike || "",
          fulldayothers: matchingCharge.fulldayothers || "",
          category: matchingCharge.category || "",
          chargeid: matchingCharge.chargeid || "",
          // Get enable flags from parkingCharges root level
          carenable: parkingCharges.carenable?.toString() || "",
          bikeenable: parkingCharges.bikeenable?.toString() || "",
          othersenable: parkingCharges.othersenable?.toString() || "",
          // Store actual amounts extracted from charges array (by type matching)
          cartemp: chargeAmounts.cartemp,
          biketemp: chargeAmounts.biketemp,
          otherstemp: chargeAmounts.otherstemp,
          carfullday: chargeAmounts.carfullday,
          bikefullday: chargeAmounts.bikefullday,
          othersfullday: chargeAmounts.othersfullday,
          carmonthly: chargeAmounts.carmonthly,
          bikemonthly: chargeAmounts.bikemonthly,
          othersmonthly: chargeAmounts.othersmonthly,
          carweekly: parkingCharges.carweekly?.toString() || "",
          bikeweekly: parkingCharges.bikeweekly?.toString() || "",
          othersweekly: parkingCharges.othersweekly?.toString() || "",
          car15day: parkingCharges.car15day?.toString() || "",
          bike15day: parkingCharges.bike15day?.toString() || "",
          others15day: parkingCharges.others15day?.toString() || "",
          car12h: parkingCharges.car12h?.toString() || "",
          bike12h: parkingCharges.bike12h?.toString() || "",
          others12h: parkingCharges.others12h?.toString() || "",
          car48h: parkingCharges.car48h?.toString() || "",
          bike48h: parkingCharges.bike48h?.toString() || "",
          others48h: parkingCharges.others48h?.toString() || "",
          car72h: parkingCharges.car72h?.toString() || "",
          bike72h: parkingCharges.bike72h?.toString() || "",
          others72h: parkingCharges.others72h?.toString() || "",
        };

        vendorChargesData = {
          fulldaycar: parkingCharges.fulldaycar?.toString() || "",
          fulldaybike: parkingCharges.fulldaybike?.toString() || "",
          fulldayothers: parkingCharges.fulldayothers?.toString() || "",
          carenable: parkingCharges.carenable?.toString() || "",
          bikeenable: parkingCharges.bikeenable?.toString() || "",
          othersenable: parkingCharges.othersenable?.toString() || "",
          cartemp: parkingCharges.cartemp?.toString() || "",
          biketemp: parkingCharges.biketemp?.toString() || "",
          otherstemp: parkingCharges.otherstemp?.toString() || "",
          carfullday: parkingCharges.carfullday?.toString() || "",
          bikefullday: parkingCharges.bikefullday?.toString() || "",
          othersfullday: parkingCharges.othersfullday?.toString() || "",
          carmonthly: parkingCharges.carmonthly?.toString() || "",
          bikemonthly: parkingCharges.bikemonthly?.toString() || "",
          othersmonthly: parkingCharges.othersmonthly?.toString() || "",
          carweekly: parkingCharges.carweekly?.toString() || "",
          bikeweekly: parkingCharges.bikeweekly?.toString() || "",
          othersweekly: parkingCharges.othersweekly?.toString() || "",
          car15day: parkingCharges.car15day?.toString() || "",
          bike15day: parkingCharges.bike15day?.toString() || "",
          others15day: parkingCharges.others15day?.toString() || "",
          car12h: parkingCharges.car12h?.toString() || "",
          bike12h: parkingCharges.bike12h?.toString() || "",
          others12h: parkingCharges.others12h?.toString() || "",
          car48h: parkingCharges.car48h?.toString() || "",
          bike48h: parkingCharges.bike48h?.toString() || "",
          others48h: parkingCharges.others48h?.toString() || "",
          car72h: parkingCharges.car72h?.toString() || "",
          bike72h: parkingCharges.bike72h?.toString() || "",
          others72h: parkingCharges.others72h?.toString() || "",
        };
      }
      // (debug log removed)
    } catch (chargesError) {
      console.error("Error fetching charges for booking:", chargesError);
      // Continue with booking creation even if charges fetch fails
    }

    // Extract vehicle images from multipart (Cloudinary upload is deferred to background for instant ~0.30s print)
    let vehicleImageUrls = [];
    const vehicleImageFiles = req.files?.vehicleImages
      ? (Array.isArray(req.files.vehicleImages) ? req.files.vehicleImages : [req.files.vehicleImages])
      : [];

    let valetDriverName = "";
    if (valetDriverId) {
      try {
        const ValetDriver = require("../../../models/valetDriverSchema");
        const driver = await ValetDriver.findById(valetDriverId);
        if (driver) {
          valetDriverName = [driver.firstName, driver.lastName].filter(Boolean).join(" ");
        }
      } catch (err) {
        console.error("Error fetching valet driver:", err);
      }
    }

    const newBooking = new Booking({
      userid,
      vendorId,
      vendorName,
      amount: bookingAmount,
      discountAmount: savedDiscountAmount,
      selectedMinChargeType: savedMinChargeType,
      selectedMinChargeHours: parsedMinChargeHours,
      selectedMinChargeAmount: savedMinChargeAmount,
      totalamout: totalAmount,
      gstamout: gstAmount,
      handlingfee: handlingFee,
      releasefee: releaseFee,
      recievableamount: receivableAmount,
      payableamout: payableAmount,
      hour,
      personName,
      mobileNumber,
      paymentType,
      paymentMode,
      vehicleType,
      carType,
      vehicleNumber,
      bookingDate,
      bookingTime,
      parkingDate,
      parkingTime,
      tenditivecheckout,
      subsctiptiontype,
      subsctiptionenddate: calculatedSubscriptionEndDate,
      status,
      sts,
      otp,
      approvedDate,
      approvedTime,
      cancelledDate: null,
      cancelledTime: null,
      parkedDate,
      parkedTime,
      exitvehicledate,
      exitvehicletime,
      bookType,
      isValet: (vehicleType === "Car" || vehicleType === "car") ? isValet : false,
      valetCharge: (vehicleType === "Car" || vehicleType === "car") && isValet ? valetCharge : "0",
      valetDriverId,
      valetDriverName,
      vehicleImages: vehicleImageUrls,
      allCharges: allChargesArray, // Store full charges array
      charges: chargesData,
      vendorCharges: vendorChargesData,
    });

    await newBooking.save();
    // (debug log removed)

    // Create BookingTransaction record at booking creation time for ALL booking types (Instant, Schedule, Subscription)
    try {
      const transactionDateString = formatToDDMMYYYY(bookingDate || parkingDate);

      const bookingTransaction = new BookingTransaction({
        bookingId: newBooking._id,
        vendorId: newBooking.vendorId,
        vendorName: newBooking.vendorName,
        userId: newBooking.userid,
        vehicleNumber: newBooking.vehicleNumber,
        vehicleType: newBooking.vehicleType,
        personName: newBooking.personName,
        mobileNumber: newBooking.mobileNumber,

        paymentMode: newBooking.paymentMode,
        // Transaction details
        bookingAmount: newBooking.amount,
        gstAmount: newBooking.gstamout,
        handlingFee: newBooking.handlingfee,
        totalAmount: newBooking.totalamout,
        platformFee: newBooking.releasefee,
        receivableAmount: newBooking.recievableamount,
        payableAmount: newBooking.payableamout,
        // Charges details
        charges: newBooking.charges,
        vendorCharges: newBooking.vendorCharges,
        allCharges: newBooking.allCharges || [],
        // Booking details
        bookingDate: newBooking.bookingDate,
        parkingDate: newBooking.parkingDate,
        exitDate: newBooking.exitvehicledate || null,
        bookingTime: newBooking.bookingTime,
        parkingTime: newBooking.parkingTime,
        exitTime: newBooking.exitvehicletime || null,
        // Booking type
        bookingType: newBooking.bookType,
        subscriptionType: newBooking.subsctiptiontype,
        subscriptionEndDate: calculatedSubscriptionEndDate,
        sts: newBooking.sts || null, // Store sts from booking (Instant, Schedule, Subscription)
        // Transaction date
        transactionDateString: transactionDateString,
        status: 'active',
        invoiceId: newBooking.invoiceid,
        completedAt: null, // Not completed yet at booking creation
        settlemtstatus: 'pending',
        vehicleImages: newBooking.vehicleImages || []
      });

      await bookingTransaction.save();
      // (debug logs removed)
    } catch (transactionErr) {
      console.error(`[${new Date().toISOString()}] ❌ Error creating BookingTransaction at booking creation (vendor):`, transactionErr);
      // Don't fail the request if transaction creation fails, but log it
    }

    // Feedback is now stored directly in the booking document (initialized with default values)
    // No need to create separate feedback entry

    // ✅ Send notifications for subscription bookings
    if (isSubscriptionSts(sts)) {
      // Vendor notification for subscription start
      const vendorSubscriptionNotification = {
        notification: {
          title: "Subscription Booking Started",
          body: personName ? `${personName}'s subscription booking has started.` : "Subscription booking has started.",
        },
        android: {
          notification: {
            sound: "default",
            priority: "high",
          },
        },
        apns: {
          payload: {
            aps: {
              sound: "default",
            },
          },
        },
      };

      const vendorFcmTokens = vendorData.fcmTokens || [];
      const vendorInvalidTokens = [];

      if (vendorFcmTokens.length > 0) {
        const vendorPromises = vendorFcmTokens.map(async (token) => {
          try {
            const message = { ...vendorSubscriptionNotification, token };
            const response = await admin.messaging().send(message);
            // (debug log removed)
          } catch (error) {
            console.error(`Error sending vendor subscription notification to token: ${token}`, error);
            if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
              vendorInvalidTokens.push(token);
            }
          }
        });

        await Promise.all(vendorPromises);

        if (vendorInvalidTokens.length > 0) {
          await vendorModel.updateOne(
            { _id: vendorId },
            { $pull: { fcmTokens: { $in: vendorInvalidTokens } } }
          );
          // (debug log removed)
        }
      } else {
        // (debug log removed)
      }

      // Customer notification for subscription start
      const matchedUsers = await User.find({
        $or: [{ userMobile: mobileNumber }, { vehicleNumber: vehicleNumber }],
      });

      if (matchedUsers && matchedUsers.length > 0) {
        const userSubscriptionNotification = {
          notification: {
            title: "Parking Started!",
            body: `Your subscription parking at ${vendorName} has begun.`,
          },
          android: {
            notification: {
              sound: "default",
              priority: "high",
            },
          },
          apns: {
            payload: {
              aps: {
                sound: "default",
              },
            },
          },
        };

        const allUserTokens = [];
        const userTokenMap = new Map();

        matchedUsers.forEach((user) => {
          if (user.userfcmTokens?.length > 0) {
            user.userfcmTokens.forEach((token) => {
              allUserTokens.push(token);
              userTokenMap.set(token, user._id);
            });
          }
        });

        if (allUserTokens.length > 0) {
          const userInvalidTokens = [];
          const userNotificationPromises = allUserTokens.map(async (token) => {
            try {
              const message = { ...userSubscriptionNotification, token };
              const response = await admin.messaging().send(message);
              // (debug log removed)
            } catch (error) {
              console.error(`Error sending user subscription notification to token: ${token}`, error);
              if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                userInvalidTokens.push(token);
              }
            }
          });

          await Promise.all(userNotificationPromises);

          if (userInvalidTokens.length > 0) {
            const userUpdatePromises = [];
            const tokensByUser = new Map();

            userInvalidTokens.forEach((token) => {
              const userId = userTokenMap.get(token);
              if (userId) {
                if (!tokensByUser.has(userId)) {
                  tokensByUser.set(userId, []);
                }
                tokensByUser.get(userId).push(token);
              }
            });

            for (const [userId, tokens] of tokensByUser) {
              userUpdatePromises.push(
                User.updateOne(
                  { _id: userId },
                  { $pull: { userfcmTokens: { $in: tokens } } }
                )
              );
            }

            await Promise.all(userUpdatePromises);
            // (debug log removed)
          }
        } else {
          // (debug log removed)
        }
      } else {
        // (debug log removed)
      }
    }

    // ✅ Existing notification for booking success
    const vendorNotification = new Notification({
      vendorId: vendorId,
      userId: userid,
      bookingId: newBooking._id,
      title: "Booking Successful",
      message: `Booking successful for vehicle ${vehicleNumber} on ${parkingDate} at ${parkingTime}.`,
      vehicleType: vehicleType,
      vehicleNumber: vehicleNumber,
      createdAt: new Date(),
      read: false,
      sts: sts,
      bookingtype: bookType,
      otp: otp.toString(),
      vendorname: vendorName,
      parkingDate: parkingDate,
      parkingTime: parkingTime,
      bookingdate: bookingDate,
      schedule: `${parkingDate} ${parkingTime}`,
      notificationdtime: `${bookingDate} ${bookingTime}`,
      status: status,
    });

    await vendorNotification.save();

    // Check if this is user's first booking and send first-time booking notification
    if (userid) {
      try {
        const previousBookingCount = await Booking.countDocuments({ userid: userid });
        if (previousBookingCount === 1) {
          // This is the first booking (current booking is the only one)
          const firstTimeNotification = new Notification({
            vendorId: vendorId,
            userId: userid,
            bookingId: newBooking._id,
            title: "First-time Booking",
            message: `You're all set! Congratulations on your 1st booking with parkmywheels @ ${vendorName}`,
            vehicleType: vehicleType,
            vehicleNumber: vehicleNumber,
            createdAt: new Date(),
            read: false,
            sts: sts,
            bookingtype: bookType,
            vendorname: vendorName,
            parkingDate: parkingDate,
            parkingTime: parkingTime,
            bookingdate: bookingDate,
            notificationdtime: `${bookingDate} ${bookingTime}`,
            schedule: `${parkingDate} ${parkingTime}`,
            status: status,
          });
          await firstTimeNotification.save();
          // (debug log removed)

          // Send FCM notification for first-time booking
          const user = await userModel.findOne({ uuid: userid }, { userfcmTokens: 1 });
          if (user?.userfcmTokens?.length > 0) {
            const firstTimeFcmMessage = {
              notification: {
                title: "First-time Booking",
                body: `You're all set! Congratulations on your 1st booking with parkmywheels @ ${vendorName}`,
              },
              data: {
                bookingId: newBooking._id.toString(),
                vehicleType,
                type: "first_booking",
              },
              android: { notification: { sound: "default", priority: "high" } },
              apns: { payload: { aps: { sound: "default" } } },
            };
            const invalidTokens = [];
            for (const token of user.userfcmTokens) {
              try {
                await admin.messaging().send({ ...firstTimeFcmMessage, token });
              } catch (error) {
                if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                  invalidTokens.push(token);
                }
              }
            }
            if (invalidTokens.length > 0) {
              await userModel.updateOne(
                { uuid: userid },
                { $pull: { userfcmTokens: { $in: invalidTokens } } }
              );
            }
          }
        }
      } catch (firstTimeErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error sending first-time booking notification:`, firstTimeErr);
      }
    }

    // Send GST Invoice Ready Notification for subscription bookings
    if (isSubscriptionSts(sts)) {
      try {
        await sendInvoiceReadyNotification(newBooking, newBooking._id);
      } catch (invoiceErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error sending invoice notification after subscription booking creation:`, invoiceErr);
      }
    }

    const vendorNotificationMessage = {
      notification: {
        title: "Booking Successful",
        body: `Booking successful for vehicle ${vehicleNumber} on ${parkingDate} at ${parkingTime}.`,
      },
      android: {
        notification: {
          sound: "default",
          priority: "high",
        },
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
          },
        },
      },
    };

    const vendorFcmTokens = vendorData.fcmTokens || [];
    const vendorInvalidTokens = [];

    if (vendorFcmTokens.length > 0) {
      const vendorPromises = vendorFcmTokens.map(async (token) => {
        try {
          const message = { ...vendorNotificationMessage, token };
          const response = await admin.messaging().send(message);
          // (debug log removed)
        } catch (error) {
          console.error(`Error sending vendor notification to token: ${token}`, error);
          if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
            vendorInvalidTokens.push(token);
          }
        }
      });

      await Promise.all(vendorPromises);

      if (vendorInvalidTokens.length > 0) {
        await vendorModel.updateOne(
          { _id: vendorId },
          { $pull: { fcmTokens: { $in: vendorInvalidTokens } } }
        );
        // (debug log removed)
      }
    } else {
      // (debug log removed)
    }

    if (mobileNumber) {
      // Clean mobile number
      let cleanedMobile = mobileNumber.replace(/[^0-9]/g, "");
      if (cleanedMobile.length === 10) {
        cleanedMobile = "91" + cleanedMobile;
      }

      // --- Subscription SMS Handling ---
      if (isSubscriptionSts(sts)) {
        // 1️⃣ First subscription SMS - REMOVED as requested
        // let smsText1 = `Dear ${personName}, ${hour || "30 days"} Parking subscription for ${vehicleNumber} from ${parkingDate} to ${subsctiptionenddate || ""} at ${vendorName} is confirmed. Fees paid: ${amount}. View invoice on ParkMyWheels app.`;
        // let dltTemplateId1 = process.env.VISPL_TEMPLATE_ID_SUBSCRIPTION || "YOUR_SUBSCRIPTION_TEMPLATE_ID";
        // await sendSMS(cleanedMobile, smsText1, dltTemplateId1);

        // 2️⃣ Second subscription receipt SMS
        let smsText2 = `Dear ${personName}, your monthly parking subscription confirmed. Period ${parkingDate} to ${subsctiptionenddate || ""} at location ${vendorName}. Fees paid ${amount}. Transaction ID ${newBooking._id}. Download invoice from ParkMyWheels app. Issued by ParkMyWheels-Smart Parking Made Easy.`;
        let dltTemplateId2 = process.env.VISPL_TEMPLATE_SUNRECEIPT || "1007109197298830403";
        await sendSMS(cleanedMobile, smsText2, dltTemplateId2);
      } else {
        // Non-subscription SMS
        let smsText = `Hi, your vehicle spot at ${vendorName} on ${parkingDate} at ${parkingTime} for your vehicle: ${vehicleNumber} is confirmed. Drive in & park smart with ParkMyWheels.`;
        let dltTemplateId = process.env.VISPL_TEMPLATE_ID_BOOKING || "YOUR_BOOKING_TEMPLATE_ID";
        await sendSMS(cleanedMobile, smsText, dltTemplateId);
      }

      const matchedUsers = await User.find({
        $or: [{ userMobile: mobileNumber }, { vehicleNumber: vehicleNumber }],
      });

      if (matchedUsers && matchedUsers.length > 0) {
        const userNotificationMessage = {
          notification: {
            title: "Booking Confirmed",
            body: `Your booking for ${vehicleNumber} at ${vendorName} on ${parkingDate} ${parkingTime} is confirmed.`,
          },
          android: {
            notification: { sound: "default", priority: "high" },
          },
          apns: {
            payload: { aps: { sound: "default" } },
          },
        };

        const allUserTokens = [];
        const userTokenMap = new Map();

        matchedUsers.forEach((user) => {
          if (user.userfcmTokens?.length > 0) {
            user.userfcmTokens.forEach((token) => {
              allUserTokens.push(token);
              userTokenMap.set(token, user._id);
            });
          }
        });

        if (allUserTokens.length > 0) {
          const userInvalidTokens = [];
          const userNotificationPromises = allUserTokens.map(async (token) => {
            try {
              const message = { ...userNotificationMessage, token };
              const response = await admin.messaging().send(message);
              // (debug log removed)
            } catch (error) {
              console.error(`Error sending user notification to token: ${token}`, error);
              if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                userInvalidTokens.push(token);
              }
            }
          });

          await Promise.all(userNotificationPromises);

          if (userInvalidTokens.length > 0) {
            const userUpdatePromises = [];
            const tokensByUser = new Map();

            userInvalidTokens.forEach((token) => {
              const userId = userTokenMap.get(token);
              if (userId) {
                if (!tokensByUser.has(userId)) {
                  tokensByUser.set(userId, []);
                }
                tokensByUser.get(userId).push(token);
              }
            });

            for (const [userId, tokens] of tokensByUser) {
              userUpdatePromises.push(
                User.updateOne(
                  { _id: userId },
                  { $pull: { userfcmTokens: { $in: tokens } } }
                )
              );
            }

            await Promise.all(userUpdatePromises);
            // (debug log removed)
          }
        } else {
          // (debug log removed)
        }
      } else {
        // (debug log removed)
      }
    }

    // Log Activity for Vendor Creation
    const { logActivity } = require("../../../utils/activityLogger");
    await logActivity({
      req,
      actor: { vendorId: newBooking.vendorId },
      actorType: "VENDOR",
      action: "CREATE_BOOKING",
      resourceType: "BOOKING",
      resourceId: newBooking._id,
      details: {
        amount: newBooking.amount,
        vehicleNumber: newBooking.vehicleNumber,
        type: "machine"
      }
    });

    // Since a machine/vendor booking is instantly parked, log parking as well
    await logActivity({
      req,
      actor: { vendorId: newBooking.vendorId },
      actorType: "VENDOR",
      action: "PARKING",
      resourceType: "BOOKING",
      resourceId: newBooking._id,
      details: {
        vehicleNumber: newBooking.vehicleNumber,
        parkedDate: newBooking.parkedDate,
        parkedTime: newBooking.parkedTime
      }
    });

    res.status(200).json({
      message: "Booking created successfully",
      bookingId: newBooking._id,
      booking: {
        _id: newBooking._id,
        invoiceid: newBooking.invoiceid,
        amount: newBooking.amount,
        totalamout: newBooking.totalamout,
        gstamout: newBooking.gstamout,
        handlingfee: newBooking.handlingfee,
        releasefee: newBooking.releasefee,
        recievableamount: newBooking.recievableamount,
        payableamout: newBooking.payableamout,
        subscriptionenddate: newBooking.subsctiptionenddate,
        vehicleImages: newBooking.vehicleImages || [],
      },
      otp,
      bookType,
      sts,
    });

    // Fast Cloudinary upload in background so booking response & thermal paper print are INSTANT (~0.30s)
    if (vehicleImageFiles.length > 0) {
      setImmediate(async () => {
        try {
          const uploadedUrls = [];
          for (const file of vehicleImageFiles) {
            if (file && file.buffer) {
              const url = await uploadImage(file.buffer, "bookings/vehicle-images");
              if (url) uploadedUrls.push(url);
            }
          }
          if (uploadedUrls.length > 0) {
            await Booking.updateOne(
              { _id: newBooking._id },
              { $set: { vehicleImages: uploadedUrls } }
            );
            await BookingTransaction.updateOne(
              { bookingId: newBooking._id },
              { $set: { vehicleImages: uploadedUrls } }
            );
          }
        } catch (uploadErr) {
          console.error("Background vehicle images upload error:", uploadErr);
        }
      });
    }
  } catch (error) {
    console.error("Error creating booking:", error);
    res.status(500).json({ error: error.message });
  }
};
exports.vendorcreateBooking = async (req, res) => {
  try {
    const {
      userid,
      vendorId,
      vendorName,
      amount,
      discountAmount = "0",
      selectedMinChargeType = "",
      selectedMinChargeHours = 0,
      selectedMinChargeAmount = "0",
      hour,
      personName,
      mobileNumber,
      paymentType,
      paymentMode,
      vehicleType,
      carType,
      vehicleNumber,
      bookingDate,
      bookingTime,
      parkingDate,
      parkingTime,
      tenditivecheckout,
      subsctiptiontype,
      subsctiptionenddate,
      status,
      sts,
      exitvehicledate,
      exitvehicletime,
      approvedDate = null,
      approvedTime = null,
      parkedDate = null,
      parkedTime = null,
      bookType,
      isValet = false,
      valetCharge = "0",
      valetDriverId = "",
    } = req.body;

    // (debug log removed)

    // ✅ Check available slots before creating a booking
    const vendorData = await vendorModel.findOne(
      { _id: vendorId },
      { parkingEntries: 1, fcmTokens: 1, platformfee: 1, customerplatformfee: 1, maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1 }
    );

    if (!vendorData) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const parkingEntries = vendorData.parkingEntries.reduce((acc, entry) => {
      const type = entry.type.trim();
      acc[type] = parseInt(entry.count) || 0;
      return acc;
    }, {});

    const totalAvailableSlots = {
      Cars: parkingEntries["Cars"] || 0,
      Bikes: parkingEntries["Bikes"] || 0,
      Others: parkingEntries["Others"] || 0,
    };

    const aggregationResult = await Booking.aggregate([
      { $match: { vendorId: vendorId, status: { $in: ["PENDING", "PARKED", "Parked", "APPROVED", "Approved"] } } },
      { $group: { _id: "$vehicleType", count: { $sum: 1 } } },
    ]);

    let bookedSlots = { Cars: 0, Bikes: 0, Others: 0 };

    aggregationResult.forEach(({ _id, count }) => {
      if (_id === "Car") bookedSlots.Cars = count;
      else if (_id === "Bike") bookedSlots.Bikes = count;
      else bookedSlots.Others = count;
    });

    const availableSlots = {
      Cars: totalAvailableSlots.Cars - bookedSlots.Cars,
      Bikes: totalAvailableSlots.Bikes - bookedSlots.Bikes,
      Others: totalAvailableSlots.Others - bookedSlots.Others,
    };

    if (vehicleType === "Car" && availableSlots.Cars <= 0) {
      return res.status(400).json({ message: "No available slots for Cars" });
    } else if (vehicleType === "Bike" && availableSlots.Bikes <= 0) {
      return res.status(400).json({ message: "No available slots for Bikes" });
    } else if (vehicleType === "Others" && availableSlots.Others <= 0) {
      return res.status(400).json({ message: "No available slots for Others" });
    }


    // ✅ Initialize booking financials
    let bookingAmount = 0;
    let totalAmount = 0;
    let gstAmount = 0;
    let handlingFee = 0;
    let releaseFee = 0;
    let receivableAmount = 0;
    let payableAmount = 0;

    // ✅ Calculate amounts (Max cap strictly applicable to instant parking only)
    const isPass = isPassOrSubscriptionBooking({ sts, bookType, subsctiptiontype });
    const cappedRaw = !isPass ? applyMaxCap(parseFloat(amount) || 0, vehicleType, vendorData) : (parseFloat(amount) || 0);
    const roundedAmount = Math.ceil(cappedRaw);
    bookingAmount = roundedAmount.toFixed(2);
    totalAmount = bookingAmount;
    const parsedDiscount = Math.max(0, parseFloat(discountAmount) || 0);
    const savedDiscountAmount = parsedDiscount > 0 ? String(parsedDiscount) : "0";
    const parsedMinChargeHours = Math.max(0, parseInt(selectedMinChargeHours, 10) || 0);
    const parsedMinChargeAmt = Math.max(0, parseFloat(selectedMinChargeAmount) || 0);
    const savedMinChargeType = (selectedMinChargeType || "").toString().trim();
    const savedMinChargeAmount = parsedMinChargeAmt > 0 ? String(parsedMinChargeAmt) : "0";

    // (debug logs removed)

    // Platform fee calculation: use platformfee if userid exists, otherwise use customerplatformfee
    let platformFeePercentage = 0;
    if (userid) {
      platformFeePercentage = parseFloat(vendorData.customerplatformfee) || 0;
    } else {
      platformFeePercentage = parseFloat(vendorData.platformfee) || 0;
    }
    platformFeePercentage = Math.ceil(platformFeePercentage);
    // (debug log removed)

    const platformFee = (roundedAmount * platformFeePercentage) / 100;
    releaseFee = platformFee.toFixed(2);
    // (debug log removed)

    const receivable = roundedAmount - platformFee;
    receivableAmount = receivable.toFixed(2);
    // (debug log removed)
    payableAmount = receivableAmount;
    // (debug log removed)

    const otp = Math.floor(100000 + Math.random() * 900000);

    // Fetch charges based on vendorId at booking time
    let chargesData = null;
    let vendorChargesData = null;
    let allChargesArray = []; // Store full charges array
    try {
      const parkingCharges = await Parkingcharges.findOne({ vendorid: vendorId });
      if (parkingCharges) {
        // Store the complete charges array
        if (parkingCharges.charges && Array.isArray(parkingCharges.charges)) {
          allChargesArray = parkingCharges.charges.map(charge => ({
            type: charge.type || "",
            amount: charge.amount || "",
            category: charge.category || "",
            chargeid: charge.chargeid || "",
            _id: charge._id?.toString() || ""
          }));
        }

        // Get the charge that matches the vehicle type (for the matching charge object)
        const matchingCharge = parkingCharges.charges?.find(
          (charge) => charge.category === vehicleType
        ) || parkingCharges.charges?.[0] || {};

        // Extract all charge amounts using helper function (finds by type, not chargeid)
        const chargeAmounts = extractChargeAmounts(parkingCharges);

        // IMPORTANT: Store the actual amounts extracted from charges array, not boolean flags
        chargesData = {
          type: matchingCharge.type || "",
          amount: matchingCharge.amount || "",
          fulldaybike: matchingCharge.fulldaybike || "",
          fulldayothers: matchingCharge.fulldayothers || "",
          category: matchingCharge.category || "",
          chargeid: matchingCharge.chargeid || "",
          // Get enable flags from parkingCharges root level
          carenable: parkingCharges.carenable?.toString() || "",
          bikeenable: parkingCharges.bikeenable?.toString() || "",
          othersenable: parkingCharges.othersenable?.toString() || "",
          // Store actual amounts extracted from charges array (by type matching)
          cartemp: chargeAmounts.cartemp,
          biketemp: chargeAmounts.biketemp,
          otherstemp: chargeAmounts.otherstemp,
          carfullday: chargeAmounts.carfullday,
          bikefullday: chargeAmounts.bikefullday,
          othersfullday: chargeAmounts.othersfullday,
          carmonthly: chargeAmounts.carmonthly,
          bikemonthly: chargeAmounts.bikemonthly,
          othersmonthly: chargeAmounts.othersmonthly,
          carweekly: parkingCharges.carweekly?.toString() || "",
          bikeweekly: parkingCharges.bikeweekly?.toString() || "",
          othersweekly: parkingCharges.othersweekly?.toString() || "",
          car15day: parkingCharges.car15day?.toString() || "",
          bike15day: parkingCharges.bike15day?.toString() || "",
          others15day: parkingCharges.others15day?.toString() || "",
          car12h: parkingCharges.car12h?.toString() || "",
          bike12h: parkingCharges.bike12h?.toString() || "",
          others12h: parkingCharges.others12h?.toString() || "",
          car48h: parkingCharges.car48h?.toString() || "",
          bike48h: parkingCharges.bike48h?.toString() || "",
          others48h: parkingCharges.others48h?.toString() || "",
          car72h: parkingCharges.car72h?.toString() || "",
          bike72h: parkingCharges.bike72h?.toString() || "",
          others72h: parkingCharges.others72h?.toString() || "",
        };

        vendorChargesData = {
          fulldaycar: parkingCharges.fulldaycar?.toString() || "",
          fulldaybike: parkingCharges.fulldaybike?.toString() || "",
          fulldayothers: parkingCharges.fulldayothers?.toString() || "",
          carenable: parkingCharges.carenable?.toString() || "",
          bikeenable: parkingCharges.bikeenable?.toString() || "",
          othersenable: parkingCharges.othersenable?.toString() || "",
          cartemp: parkingCharges.cartemp?.toString() || "",
          biketemp: parkingCharges.biketemp?.toString() || "",
          otherstemp: parkingCharges.otherstemp?.toString() || "",
          carfullday: parkingCharges.carfullday?.toString() || "",
          bikefullday: parkingCharges.bikefullday?.toString() || "",
          othersfullday: parkingCharges.othersfullday?.toString() || "",
          carmonthly: parkingCharges.carmonthly?.toString() || "",
          bikemonthly: parkingCharges.bikemonthly?.toString() || "",
          othersmonthly: parkingCharges.othersmonthly?.toString() || "",
          carweekly: parkingCharges.carweekly?.toString() || "",
          bikeweekly: parkingCharges.bikeweekly?.toString() || "",
          othersweekly: parkingCharges.othersweekly?.toString() || "",
          car15day: parkingCharges.car15day?.toString() || "",
          bike15day: parkingCharges.bike15day?.toString() || "",
          others15day: parkingCharges.others15day?.toString() || "",
          car12h: parkingCharges.car12h?.toString() || "",
          bike12h: parkingCharges.bike12h?.toString() || "",
          others12h: parkingCharges.others12h?.toString() || "",
          car48h: parkingCharges.car48h?.toString() || "",
          bike48h: parkingCharges.bike48h?.toString() || "",
          others48h: parkingCharges.others48h?.toString() || "",
          car72h: parkingCharges.car72h?.toString() || "",
          bike72h: parkingCharges.bike72h?.toString() || "",
          others72h: parkingCharges.others72h?.toString() || "",
        };
      }
      // (debug log removed)
    } catch (chargesError) {
      console.error("Error fetching charges for booking:", chargesError);
      // Continue with booking creation even if charges fetch fails
    }

    // Extract vehicle images from multipart (Cloudinary upload is deferred to background for instant ~0.30s print)
    let vehicleImageUrls = [];
    const vehicleImageFiles = req.files?.vehicleImages
      ? (Array.isArray(req.files.vehicleImages) ? req.files.vehicleImages : [req.files.vehicleImages])
      : [];

    let valetDriverName = "";
    if (valetDriverId) {
      try {
        const driver = await ValetDriver.findById(valetDriverId);
        if (driver) {
          valetDriverName = [driver.firstName, driver.lastName].filter(Boolean).join(" ");
        }
      } catch (err) {
        console.error("Error fetching valet driver:", err);
      }
    }

    const newBooking = new Booking({
      userid,
      vendorId,
      vendorName,
      amount: bookingAmount,
      discountAmount: savedDiscountAmount,
      selectedMinChargeType: savedMinChargeType,
      selectedMinChargeHours: parsedMinChargeHours,
      selectedMinChargeAmount: savedMinChargeAmount,
      totalamout: totalAmount,
      gstamout: gstAmount,
      handlingfee: handlingFee,
      releasefee: releaseFee,
      recievableamount: receivableAmount,
      payableamout: payableAmount,
      hour,
      personName,
      mobileNumber,
      paymentType,
      paymentMode,
      vehicleType,
      carType,
      vehicleNumber,
      bookingDate,
      bookingTime,
      parkingDate,
      parkingTime,
      tenditivecheckout,
      subsctiptiontype,
      subsctiptionenddate,
      status,
      sts,
      otp,
      approvedDate,
      approvedTime,
      cancelledDate: null,
      cancelledTime: null,
      parkedDate,
      parkedTime,
      exitvehicledate,
      exitvehicletime,
      bookType,
      isValet: (vehicleType === "Car" || vehicleType === "car") ? isValet : false,
      valetCharge: (vehicleType === "Car" || vehicleType === "car") && isValet ? valetCharge : "0",
      valetDriverId,
      valetDriverName,
      vehicleImages: vehicleImageUrls,
      allCharges: allChargesArray, // Store full charges array
      charges: chargesData,
      vendorCharges: vendorChargesData,
    });

    await newBooking.save();

    // Log Activity
    const { logActivity } = require("../../../utils/activityLogger");
    await logActivity({
      req,
      actor: { vendorId: vendorId },
      actorType: "VENDOR",
      action: "CREATE_BOOKING",
      resourceType: "BOOKING",
      resourceId: newBooking._id,
      details: {
        vehicleType,
        vehicleNumber,
        amount: bookingAmount
      }
    });

    // If status is instantly set to PARKED or active, log PARKING
    await logActivity({
      req,
      actor: { vendorId: vendorId },
      actorType: "VENDOR",
      action: "PARKING",
      resourceType: "BOOKING",
      resourceId: newBooking._id,
      details: {
        vehicleNumber,
        parkedDate,
        parkedTime
      }
    });

    // Create BookingTransaction record at booking creation time for ALL booking types (Instant, Schedule, Subscription)
    try {
      const transactionDateString = formatToDDMMYYYY(bookingDate || parkingDate);

      const bookingTransaction = new BookingTransaction({
        bookingId: newBooking._id,
        vendorId: newBooking.vendorId,
        vendorName: newBooking.vendorName,
        userId: newBooking.userid,
        vehicleNumber: newBooking.vehicleNumber,
        vehicleType: newBooking.vehicleType,
        personName: newBooking.personName,
        mobileNumber: newBooking.mobileNumber,
        paymentMode: newBooking.paymentMode,
        // Transaction details
        bookingAmount: newBooking.amount,
        gstAmount: newBooking.gstamout,
        handlingFee: newBooking.handlingfee,
        totalAmount: newBooking.totalamout,
        platformFee: newBooking.releasefee,
        receivableAmount: newBooking.recievableamount,
        payableAmount: newBooking.payableamout,
        // Charges details
        charges: newBooking.charges,
        vendorCharges: newBooking.vendorCharges,
        allCharges: newBooking.allCharges || [],
        // Booking details
        bookingDate: newBooking.bookingDate,
        parkingDate: newBooking.parkingDate,
        exitDate: newBooking.exitvehicledate || null,
        bookingTime: newBooking.bookingTime,
        parkingTime: newBooking.parkingTime,
        exitTime: newBooking.exitvehicletime || null,
        // Booking type
        bookingType: newBooking.bookType,
        subscriptionType: newBooking.subsctiptiontype,
        subscriptionEndDate: newBooking.subsctiptionenddate,
        sts: newBooking.sts || null, // Store sts from booking (Instant, Schedule, Subscription)
        // Transaction date
        transactionDateString: transactionDateString,
        status: 'active',
        invoiceId: newBooking.invoiceid,
        completedAt: null, // Not completed yet at booking creation
        settlemtstatus: 'pending'
      });

      await bookingTransaction.save();
      // (debug logs removed)
    } catch (transactionErr) {
      console.error(`[${new Date().toISOString()}] ❌ Error creating BookingTransaction at booking creation (vendor):`, transactionErr);
      // Don't fail the request if transaction creation fails, but log it
    }

    // Feedback is now stored directly in the booking document (initialized with default values)
    // No need to create separate feedback entry

    // ✅ Send notifications for subscription bookings
    if (isSubscriptionSts(sts)) {
      // Vendor notification for subscription start
      const vendorSubscriptionNotification = {
        notification: {
          title: "Subscription Booking Started",
          body: personName ? `${personName}'s subscription booking has started.` : "Subscription booking has started.",
        },
        android: {
          notification: {
            sound: "default",
            priority: "high",
          },
        },
        apns: {
          payload: {
            aps: {
              sound: "default",
            },
          },
        },
      };

      const vendorFcmTokens = vendorData.fcmTokens || [];
      const vendorInvalidTokens = [];

      if (vendorFcmTokens.length > 0) {
        const vendorPromises = vendorFcmTokens.map(async (token) => {
          try {
            const message = { ...vendorSubscriptionNotification, token };
            const response = await admin.messaging().send(message);
            // (debug log removed)
          } catch (error) {
            console.error(`Error sending vendor subscription notification to token: ${token}`, error);
            if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
              vendorInvalidTokens.push(token);
            }
          }
        });

        await Promise.all(vendorPromises);

        if (vendorInvalidTokens.length > 0) {
          await vendorModel.updateOne(
            { _id: vendorId },
            { $pull: { fcmTokens: { $in: vendorInvalidTokens } } }
          );
          // (debug log removed)
        }
      } else {
        // (debug log removed)
      }

      // Customer notification for subscription start
      const matchedUsers = await User.find({
        $or: [{ userMobile: mobileNumber }, { vehicleNumber: vehicleNumber }],
      });

      if (matchedUsers && matchedUsers.length > 0) {
        const userSubscriptionNotification = {
          notification: {
            title: "Parking Started!",
            body: `Your subscription parking at ${vendorName} has begun.`,
          },
          android: {
            notification: {
              sound: "default",
              priority: "high",
            },
          },
          apns: {
            payload: {
              aps: {
                sound: "default",
              },
            },
          },
        };

        const allUserTokens = [];
        const userTokenMap = new Map();

        matchedUsers.forEach((user) => {
          if (user.userfcmTokens?.length > 0) {
            user.userfcmTokens.forEach((token) => {
              allUserTokens.push(token);
              userTokenMap.set(token, user._id);
            });
          }
        });

        if (allUserTokens.length > 0) {
          const userInvalidTokens = [];
          const userNotificationPromises = allUserTokens.map(async (token) => {
            try {
              const message = { ...userSubscriptionNotification, token };
              const response = await admin.messaging().send(message);
              // (debug log removed)
            } catch (error) {
              console.error(`Error sending user subscription notification to token: ${token}`, error);
              if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                userInvalidTokens.push(token);
              }
            }
          });

          await Promise.all(userNotificationPromises);

          if (userInvalidTokens.length > 0) {
            const userUpdatePromises = [];
            const tokensByUser = new Map();

            userInvalidTokens.forEach((token) => {
              const userId = userTokenMap.get(token);
              if (userId) {
                if (!tokensByUser.has(userId)) {
                  tokensByUser.set(userId, []);
                }
                tokensByUser.get(userId).push(token);
              }
            });

            for (const [userId, tokens] of tokensByUser) {
              userUpdatePromises.push(
                User.updateOne(
                  { _id: userId },
                  { $pull: { userfcmTokens: { $in: tokens } } }
                )
              );
            }

            await Promise.all(userUpdatePromises);
            // (debug log removed)
          }
        } else {
          // (debug log removed)
        }
      } else {
        // (debug log removed)
      }
    }

    // ✅ Existing notification for booking success
    const vendorNotification = new Notification({
      vendorId: vendorId,
      userId: userid,
      bookingId: newBooking._id,
      title: "Booking Successful",
      message: `Booking successful for vehicle ${vehicleNumber} on ${parkingDate} at ${parkingTime}.`,
      vehicleType: vehicleType,
      vehicleNumber: vehicleNumber,
      createdAt: new Date(),
      read: false,
      sts: sts,
      bookingtype: bookType,
      otp: otp.toString(),
      vendorname: vendorName,
      parkingDate: parkingDate,
      parkingTime: parkingTime,
      bookingdate: bookingDate,
      schedule: `${parkingDate} ${parkingTime}`,
      notificationdtime: `${bookingDate} ${bookingTime}`,
      status: status,
    });

    await vendorNotification.save();

    // Check if this is user's first booking and send first-time booking notification
    if (userid) {
      try {
        const previousBookingCount = await Booking.countDocuments({ userid: userid });
        if (previousBookingCount === 1) {
          // This is the first booking (current booking is the only one)
          const firstTimeNotification = new Notification({
            vendorId: vendorId,
            userId: userid,
            bookingId: newBooking._id,
            title: "First-time Booking",
            message: `You're all set! Congratulations on your 1st booking with parkmywheels @ ${vendorName}`,
            vehicleType: vehicleType,
            vehicleNumber: vehicleNumber,
            createdAt: new Date(),
            read: false,
            sts: sts,
            bookingtype: bookType,
            vendorname: vendorName,
            parkingDate: parkingDate,
            parkingTime: parkingTime,
            bookingdate: bookingDate,
            notificationdtime: `${bookingDate} ${bookingTime}`,
            schedule: `${parkingDate} ${parkingTime}`,
            status: status,
          });
          await firstTimeNotification.save();
          // (debug log removed)

          // Send FCM notification for first-time booking
          const user = await userModel.findOne({ uuid: userid }, { userfcmTokens: 1 });
          if (user?.userfcmTokens?.length > 0) {
            const firstTimeFcmMessage = {
              notification: {
                title: "First-time Booking",
                body: `You're all set! Congratulations on your 1st booking with parkmywheels @ ${vendorName}`,
              },
              data: {
                bookingId: newBooking._id.toString(),
                vehicleType,
                type: "first_booking",
              },
              android: { notification: { sound: "default", priority: "high" } },
              apns: { payload: { aps: { sound: "default" } } },
            };
            const invalidTokens = [];
            for (const token of user.userfcmTokens) {
              try {
                await admin.messaging().send({ ...firstTimeFcmMessage, token });
              } catch (error) {
                if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                  invalidTokens.push(token);
                }
              }
            }
            if (invalidTokens.length > 0) {
              await userModel.updateOne(
                { uuid: userid },
                { $pull: { userfcmTokens: { $in: invalidTokens } } }
              );
            }
          }
        }
      } catch (firstTimeErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error sending first-time booking notification:`, firstTimeErr);
      }
    }

    // Send GST Invoice Ready Notification for subscription bookings
    if (isSubscriptionSts(sts)) {
      try {
        await sendInvoiceReadyNotification(newBooking, newBooking._id);
      } catch (invoiceErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error sending invoice notification after subscription booking creation:`, invoiceErr);
      }
    }

    const vendorNotificationMessage = {
      notification: {
        title: "Booking Successful",
        body: `Booking successful for vehicle ${vehicleNumber} on ${parkingDate} at ${parkingTime}.`,
      },
      android: {
        notification: {
          sound: "default",
          priority: "high",
        },
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
          },
        },
      },
    };

    const vendorFcmTokens = vendorData.fcmTokens || [];
    const vendorInvalidTokens = [];

    if (vendorFcmTokens.length > 0) {
      const vendorPromises = vendorFcmTokens.map(async (token) => {
        try {
          const message = { ...vendorNotificationMessage, token };
          const response = await admin.messaging().send(message);
          // (debug log removed)
        } catch (error) {
          console.error(`Error sending vendor notification to token: ${token}`, error);
          if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
            vendorInvalidTokens.push(token);
          }
        }
      });

      await Promise.all(vendorPromises);

      if (vendorInvalidTokens.length > 0) {
        await vendorModel.updateOne(
          { _id: vendorId },
          { $pull: { fcmTokens: { $in: vendorInvalidTokens } } }
        );
        // (debug log removed)
      }
    } else {
      // (debug log removed)
    }

    if (mobileNumber) {
      // Clean mobile number
      let cleanedMobile = mobileNumber.replace(/[^0-9]/g, "");
      if (cleanedMobile.length === 10) {
        cleanedMobile = "91" + cleanedMobile;
      }

      // --- Subscription SMS Handling ---
      if (isSubscriptionSts(sts)) {
        // 1️⃣ First subscription SMS - REMOVED as requested
        // let smsText1 = `Dear ${personName}, ${hour || "30 days"} Parking subscription for ${vehicleNumber} from ${parkingDate} to ${subsctiptionenddate || ""} at ${vendorName} is confirmed. Fees paid: ${amount}. View invoice on ParkMyWheels app.`;
        // let dltTemplateId1 = process.env.VISPL_TEMPLATE_ID_SUBSCRIPTION || "YOUR_SUBSCRIPTION_TEMPLATE_ID";
        // await sendSMS(cleanedMobile, smsText1, dltTemplateId1);

        // 2️⃣ Second subscription receipt SMS
        let smsText2 = `Dear ${personName}, your monthly parking subscription confirmed. Period ${parkingDate} to ${subsctiptionenddate || ""} at location ${vendorName}. Fees paid ${amount}. Transaction ID ${newBooking._id}. Download invoice from ParkMyWheels app. Issued by ParkMyWheels-Smart Parking Made Easy.`;
        let dltTemplateId2 = process.env.VISPL_TEMPLATE_SUNRECEIPT || "1007109197298830403";
        await sendSMS(cleanedMobile, smsText2, dltTemplateId2);
      } else {
        // Non-subscription SMS
        let smsText = `Hi, your vehicle spot at ${vendorName} on ${parkingDate} at ${parkingTime} for your vehicle: ${vehicleNumber} is confirmed. Drive in & park smart with ParkMyWheels.`;
        let dltTemplateId = process.env.VISPL_TEMPLATE_ID_BOOKING || "YOUR_BOOKING_TEMPLATE_ID";
        await sendSMS(cleanedMobile, smsText, dltTemplateId);
      }

      const matchedUsers = await User.find({
        $or: [{ userMobile: mobileNumber }, { vehicleNumber: vehicleNumber }],
      });

      if (matchedUsers && matchedUsers.length > 0) {
        const userNotificationMessage = {
          notification: {
            title: "Booking Confirmed",
            body: `Your booking for ${vehicleNumber} at ${vendorName} on ${parkingDate} ${parkingTime} is confirmed.`,
          },
          android: {
            notification: { sound: "default", priority: "high" },
          },
          apns: {
            payload: { aps: { sound: "default" } },
          },
        };

        const allUserTokens = [];
        const userTokenMap = new Map();

        matchedUsers.forEach((user) => {
          if (user.userfcmTokens?.length > 0) {
            user.userfcmTokens.forEach((token) => {
              allUserTokens.push(token);
              userTokenMap.set(token, user._id);
            });
          }
        });

        if (allUserTokens.length > 0) {
          const userInvalidTokens = [];
          const userNotificationPromises = allUserTokens.map(async (token) => {
            try {
              const message = { ...userNotificationMessage, token };
              const response = await admin.messaging().send(message);
              // (debug log removed)
            } catch (error) {
              console.error(`Error sending user notification to token: ${token}`, error);
              if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                userInvalidTokens.push(token);
              }
            }
          });

          await Promise.all(userNotificationPromises);

          if (userInvalidTokens.length > 0) {
            const userUpdatePromises = [];
            const tokensByUser = new Map();

            userInvalidTokens.forEach((token) => {
              const userId = userTokenMap.get(token);
              if (userId) {
                if (!tokensByUser.has(userId)) {
                  tokensByUser.set(userId, []);
                }
                tokensByUser.get(userId).push(token);
              }
            });

            for (const [userId, tokens] of tokensByUser) {
              userUpdatePromises.push(
                User.updateOne(
                  { _id: userId },
                  { $pull: { userfcmTokens: { $in: tokens } } }
                )
              );
            }

            await Promise.all(userUpdatePromises);
            // (debug log removed)
          }
        } else {
          // (debug log removed)
        }
      } else {
        // (debug log removed)
      }
    }

    res.status(200).json({
      message: "Booking created successfully",
      bookingId: newBooking._id,
      booking: {
        _id: newBooking._id,
        invoiceid: newBooking.invoiceid,
        amount: newBooking.amount,
        totalamout: newBooking.totalamout,
        gstamout: newBooking.gstamout,
        handlingfee: newBooking.handlingfee,
        releasefee: newBooking.releasefee,
        recievableamount: newBooking.recievableamount,
        payableamout: newBooking.payableamout,
        subscriptionenddate: newBooking.subsctiptionenddate,
      },
      otp,
      bookType,
      sts,
    });

    // Fast Cloudinary upload in background so booking response & thermal paper print are INSTANT (~0.30s)
    if (vehicleImageFiles.length > 0) {
      setImmediate(async () => {
        try {
          const uploadedUrls = [];
          for (const file of vehicleImageFiles) {
            if (file && file.buffer) {
              const url = await uploadImage(file.buffer, "bookings/vehicle-images");
              if (url) uploadedUrls.push(url);
            }
          }
          if (uploadedUrls.length > 0) {
            await Booking.updateOne(
              { _id: newBooking._id },
              { $set: { vehicleImages: uploadedUrls } }
            );
            await BookingTransaction.updateOne(
              { bookingId: newBooking._id },
              { $set: { vehicleImages: uploadedUrls } }
            );
          }
        } catch (uploadErr) {
          console.error("Background vehicle images upload error:", uploadErr);
        }
      });
    }
  } catch (error) {
    console.error("Error creating booking:", error);
    res.status(500).json({ error: error.message });
  }
};

// 📦 Common SMS sender
async function sendSMS(to, text, dltContentId) {
  const smsParams = {
    username: process.env.VISPL_USERNAME || "Vayusutha.trans",
    password: process.env.VISPL_PASSWORD || "pdizP",
    unicode: "false",
    from: process.env.VISPL_SENDER_ID || "PRMYWH",
    to,
    text,
    dltContentId,
  };

  try {
    const smsResponse = await axios.get("https://pgapi.vispl.in/fe/api/v1/send", {
      params: smsParams,
      paramsSerializer: (params) => qs.stringify(params, { encode: true }),
      headers: { "User-Agent": "Mozilla/5.0 (Node.js)" },
    });

    // (debug log removed)
  } catch (err) {
    console.error("📛 SMS sending error:", err.message || err);
  }
}
exports.getBookingsByStatus = async (req, res) => {
  try {
    const { status } = req.params;
    const bookings = await Booking.find({ status });
    res.status(200).json({ success: true, data: bookings });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};
//sndjdn
exports.livecreateBooking = async (req, res) => {
  try {
    const {
      userid,
      vendorId,
      vendorName,
      amount,
      hour,
      personName,
      mobileNumber,
      vehicleType,
      carType,
      vehicleNumber,
      bookingDate,
      bookingTime,
      parkingDate,
      parkingTime,
      paymentType,
      paymentMode,
      tenditivecheckout,
      subsctiptiontype,
      status,
      sts,
      exitvehicledate,
      exitvehicletime,
      approvedDate,
      approvedTime,
      parkedDate,
      parkedTime,
      bookType,
    } = req.body;

    // (debug log removed)

    // Step 1: Check vendor and available slots
    const vendorData = await vendorModel.findOne({ _id: vendorId }, { parkingEntries: 1, fcmTokens: 1, platformfee: 1, customerplatformfee: 1, maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1 });
    if (!vendorData) return res.status(404).json({ message: "Vendor not found" });

    const parkingEntries = vendorData.parkingEntries.reduce((acc, entry) => {
      const type = entry.type.trim();
      acc[type] = parseInt(entry.count) || 0;
      return acc;
    }, {});

    const totalAvailableSlots = {
      Cars: parkingEntries["Cars"] || 0,
      Bikes: parkingEntries["Bikes"] || 0,
      Others: parkingEntries["Others"] || 0,
    };

    const aggregationResult = await Booking.aggregate([
      {
        $match: {
          vendorId: vendorId,
          status: "PENDING",
        },
      },
      {
        $group: {
          _id: "$vehicleType",
          count: { $sum: 1 },
        },
      },
    ]);

    let bookedSlots = {
      Cars: 0,
      Bikes: 0,
      Others: 0,
    };

    aggregationResult.forEach(({ _id, count }) => {
      if (_id === "Car") {
        bookedSlots.Cars = count;
      } else if (_id === "Bike") {
        bookedSlots.Bikes = count;
      } else {
        bookedSlots.Others = count;
      }
    });

    const availableSlots = {
      Cars: totalAvailableSlots.Cars - bookedSlots.Cars,
      Bikes: totalAvailableSlots.Bikes - bookedSlots.Bikes,
      Others: totalAvailableSlots.Others - bookedSlots.Others,
    };
    // (debug log removed)
    // (debug log removed)

    if (vehicleType === "Car" && availableSlots.Cars <= 0) {
      return res.status(400).json({ message: "No available slots for Cars" });
    } else if (vehicleType === "Bike" && availableSlots.Bikes <= 0) {
      return res.status(400).json({ message: "No available slots for Bikes" });
    } else if (vehicleType === "Others" && availableSlots.Others <= 0) {
      return res.status(400).json({ message: "No available slots for Others" });
    }

    // Check for existing booking with same vehicle and date
    if (vehicleNumber && parkingDate) {
      const bookingCheck = await checkExistingBooking(vehicleNumber, parkingDate, vendorId, sts);
      if (bookingCheck.exists) {
        return res.status(400).json({
          message: bookingCheck.message,
          error: "DUPLICATE_BOOKING"
        });
      }
    }

    // Step 2: Generate OTP and create booking
    const otp = Math.floor(100000 + Math.random() * 900000);

    // Calculate subscription end date for subscriptions
    let subscriptionEndDate = null;
    if (isSubscriptionSts(sts) && parkingDate) {
      const date = parseDDMMYYYY(parkingDate) || new Date(parkingDate);
      if (date && !isNaN(date.getTime())) {
        const sl = (sts || "").toLowerCase();
        const addDays = sl === "weekly" ? 7 : sl === "15day" ? 15 : 30;
        date.setDate(date.getDate() + addDays);
        subscriptionEndDate = date.toISOString().split("T")[0];
      }
    }

    // Fetch charges based on vendorId at booking time
    let chargesData = null;
    let vendorChargesData = null;
    let allChargesArray = []; // Store full charges array
    try {
      const parkingCharges = await Parkingcharges.findOne({ vendorid: vendorId });
      if (parkingCharges) {
        // Store the complete charges array
        if (parkingCharges.charges && Array.isArray(parkingCharges.charges)) {
          allChargesArray = parkingCharges.charges.map(charge => ({
            type: charge.type || "",
            amount: charge.amount || "",
            category: charge.category || "",
            chargeid: charge.chargeid || "",
            _id: charge._id?.toString() || ""
          }));
        }

        // Get the charge that matches the vehicle type (for the matching charge object)
        const matchingCharge = parkingCharges.charges?.find(
          (charge) => charge.category === vehicleType
        ) || parkingCharges.charges?.[0] || {};

        // Extract all charge amounts using helper function (finds by type, not chargeid)
        const chargeAmounts = extractChargeAmounts(parkingCharges);

        // IMPORTANT: Store the actual amounts extracted from charges array, not boolean flags
        chargesData = {
          type: matchingCharge.type || "",
          amount: matchingCharge.amount || "",
          fulldaybike: matchingCharge.fulldaybike || "",
          fulldayothers: matchingCharge.fulldayothers || "",
          category: matchingCharge.category || "",
          chargeid: matchingCharge.chargeid || "",
          // Get enable flags from parkingCharges root level
          carenable: parkingCharges.carenable?.toString() || "",
          bikeenable: parkingCharges.bikeenable?.toString() || "",
          othersenable: parkingCharges.othersenable?.toString() || "",
          // Store actual amounts extracted from charges array (by type matching)
          cartemp: chargeAmounts.cartemp,
          biketemp: chargeAmounts.biketemp,
          otherstemp: chargeAmounts.otherstemp,
          carfullday: chargeAmounts.carfullday,
          bikefullday: chargeAmounts.bikefullday,
          othersfullday: chargeAmounts.othersfullday,
          carmonthly: chargeAmounts.carmonthly,
          bikemonthly: chargeAmounts.bikemonthly,
          othersmonthly: chargeAmounts.othersmonthly,
          carweekly: parkingCharges.carweekly?.toString() || "",
          bikeweekly: parkingCharges.bikeweekly?.toString() || "",
          othersweekly: parkingCharges.othersweekly?.toString() || "",
          car15day: parkingCharges.car15day?.toString() || "",
          bike15day: parkingCharges.bike15day?.toString() || "",
          others15day: parkingCharges.others15day?.toString() || "",
          car12h: parkingCharges.car12h?.toString() || "",
          bike12h: parkingCharges.bike12h?.toString() || "",
          others12h: parkingCharges.others12h?.toString() || "",
          car48h: parkingCharges.car48h?.toString() || "",
          bike48h: parkingCharges.bike48h?.toString() || "",
          others48h: parkingCharges.others48h?.toString() || "",
          car72h: parkingCharges.car72h?.toString() || "",
          bike72h: parkingCharges.bike72h?.toString() || "",
          others72h: parkingCharges.others72h?.toString() || "",
        };

        vendorChargesData = {
          fulldaycar: parkingCharges.fulldaycar?.toString() || "",
          fulldaybike: parkingCharges.fulldaybike?.toString() || "",
          fulldayothers: parkingCharges.fulldayothers?.toString() || "",
          carenable: parkingCharges.carenable?.toString() || "",
          bikeenable: parkingCharges.bikeenable?.toString() || "",
          othersenable: parkingCharges.othersenable?.toString() || "",
          cartemp: parkingCharges.cartemp?.toString() || "",
          biketemp: parkingCharges.biketemp?.toString() || "",
          otherstemp: parkingCharges.otherstemp?.toString() || "",
          carfullday: parkingCharges.carfullday?.toString() || "",
          bikefullday: parkingCharges.bikefullday?.toString() || "",
          othersfullday: parkingCharges.othersfullday?.toString() || "",
          carmonthly: parkingCharges.carmonthly?.toString() || "",
          bikemonthly: parkingCharges.bikemonthly?.toString() || "",
          othersmonthly: parkingCharges.othersmonthly?.toString() || "",
          carweekly: parkingCharges.carweekly?.toString() || "",
          bikeweekly: parkingCharges.bikeweekly?.toString() || "",
          othersweekly: parkingCharges.othersweekly?.toString() || "",
          car15day: parkingCharges.car15day?.toString() || "",
          bike15day: parkingCharges.bike15day?.toString() || "",
          others15day: parkingCharges.others15day?.toString() || "",
          car12h: parkingCharges.car12h?.toString() || "",
          bike12h: parkingCharges.bike12h?.toString() || "",
          others12h: parkingCharges.others12h?.toString() || "",
          car48h: parkingCharges.car48h?.toString() || "",
          bike48h: parkingCharges.bike48h?.toString() || "",
          others48h: parkingCharges.others48h?.toString() || "",
          car72h: parkingCharges.car72h?.toString() || "",
          bike72h: parkingCharges.bike72h?.toString() || "",
          others72h: parkingCharges.others72h?.toString() || "",
        };
      }
    } catch (chargesError) {
      console.error("Error fetching charges for booking:", chargesError);
      // Continue with booking creation even if charges fetch fails
    }

    // Fetch GST and Handling Fee
    const gstFeeData = await Gstfee.findOne({});
    let gstAmount = 0;
    let handlingFee = 0;

    const rawBookingAmount = parseFloat(amount) || 0;
    const isPass = isPassOrSubscriptionBooking({ sts, bookType, subsctiptiontype });
    const cappedBookingAmount = !isPass ? applyMaxCap(rawBookingAmount, vehicleType, vendorData) : rawBookingAmount;

    if (gstFeeData) {
      const gstPercentage = parseFloat(gstFeeData.gst) || 0;
      gstAmount = (cappedBookingAmount * gstPercentage) / 100;
      handlingFee = parseFloat(gstFeeData.handlingfee) || 0;
    }

    const totalAmount = (cappedBookingAmount + gstAmount + handlingFee).toFixed(2);

    // Platform fee calculation: use platformfee if userid exists, otherwise use customerplatformfee
    let platformFeePercentage = 0;
    if (userid) {
      platformFeePercentage = parseFloat(vendorData.platformfee) || 0;
    } else {
      platformFeePercentage = parseFloat(vendorData.customerplatformfee) || 0;
    }
    const platformFee = (parseFloat(totalAmount) * platformFeePercentage) / 100;
    const releaseFee = platformFee.toFixed(2);
    const receivableAmount = (parseFloat(totalAmount) - platformFee).toFixed(2);
    const payableAmount = receivableAmount;

    const newBooking = new Booking({
      userid,
      vendorId,
      amount: cappedBookingAmount.toFixed(2),
      totalamout: totalAmount,
      gstamout: gstAmount.toFixed(2),
      handlingfee: handlingFee.toFixed(2),
      releasefee: releaseFee,
      recievableamount: receivableAmount,
      payableamout: payableAmount,
      hour,
      personName,
      vehicleType,
      vendorName,
      mobileNumber,
      paymentType,
      paymentMode,
      carType,
      vehicleNumber,
      bookingDate,
      bookingTime,
      parkingDate,
      parkingTime,
      tenditivecheckout,
      subsctiptiontype,
      status,
      sts,
      otp,
      approvedDate,
      approvedTime,
      parkedDate,
      parkedTime,
      cancelledDate: null,
      cancelledTime: null,
      settlemtstatus: "pending",
      exitvehicledate,
      exitvehicletime,
      bookType,
      subsctiptionenddate: subscriptionEndDate,
      allCharges: allChargesArray, // Store full charges array
      charges: chargesData,
      vendorCharges: vendorChargesData,
    });

    await newBooking.save();

    // Create BookingTransaction record at booking creation time - ONLY for Subscription bookings
    if (isSubscriptionSts(sts)) {
      try {
        const transactionDateString = formatToDDMMYYYY(bookingDate || parkingDate);

        const bookingTransaction = new BookingTransaction({
          bookingId: newBooking._id,
          vendorId: newBooking.vendorId,
          vendorName: newBooking.vendorName,
          userId: newBooking.userid,
          vehicleNumber: newBooking.vehicleNumber,
          vehicleType: newBooking.vehicleType,
          personName: newBooking.personName,
          mobileNumber: newBooking.mobileNumber,
          paymentMode: newBooking.paymentMode,
          // Transaction details
          bookingAmount: newBooking.amount,
          gstAmount: newBooking.gstamout,
          handlingFee: newBooking.handlingfee,
          totalAmount: newBooking.totalamout,
          platformFee: newBooking.releasefee,
          receivableAmount: newBooking.recievableamount,
          payableAmount: newBooking.payableamout,
          // Charges details
          charges: newBooking.charges,
          vendorCharges: newBooking.vendorCharges,
          allCharges: newBooking.allCharges || [],
          // Booking details
          bookingDate: newBooking.bookingDate,
          parkingDate: newBooking.parkingDate,
          exitDate: newBooking.exitvehicledate || null,
          bookingTime: newBooking.bookingTime,
          parkingTime: newBooking.parkingTime,
          exitTime: newBooking.exitvehicletime || null,
          // Booking type
          bookingType: newBooking.bookType,
          subscriptionType: newBooking.subsctiptiontype,
          subscriptionEndDate: newBooking.subsctiptionenddate,
          sts: newBooking.sts || null, // Store sts from booking
          // Transaction date
          transactionDateString: transactionDateString,
          status: 'active',
          invoiceId: newBooking.invoiceid,
          completedAt: null, // Not completed yet at booking creation
          settlemtstatus: 'pending'
        });

        await bookingTransaction.save();
        // (debug log removed)
      } catch (transactionErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error creating BookingTransaction at booking creation (live):`, transactionErr);
        // Don't fail the request if transaction creation fails, but log it
      }
    }

    // Feedback is now stored directly in the booking document (initialized with default values)
    // No need to create separate feedback entry

    // Step 3: Create Notifications (Database)
    const vendorNotif = new Notification({
      vendorId,
      userId: userid,
      bookingId: newBooking._id,
      title: "Vehicle Parked",
      message: `New booking started from ${personName} for ${parkingDate} at ${parkingTime}`,
      vehicleType,
      vehicleNumber,
      createdAt: new Date(),
      read: false,
      sts,
      bookingtype: bookType,
      otp: otp.toString(),
      vendorname: vendorName,
      parkingDate,
      parkingTime,
      bookingdate: bookingDate,
      schedule: `${parkingDate} ${parkingTime}`,
      notificationdtime: `${bookingDate} ${bookingTime}`,
      status,
    });

    const userNotif = new Notification({
      vendorId,
      userId: userid,
      bookingId: newBooking._id,
      title: "Vehicle Parked",
      message: `Your booking with ${vendorName} has been successfully confirmed for ${parkingDate} at ${parkingTime}`,
      vehicleType,
      vehicleNumber,
      createdAt: new Date(),
      read: false,
      sts,
      bookingtype: bookType,
      otp: otp.toString(),
      vendorname: vendorName,
      parkingDate,
      parkingTime,
      bookingdate: bookingDate,
      schedule: `${parkingDate} ${parkingTime}`,
      notificationdtime: `${bookingDate} ${bookingTime}`,
      status,
    });

    await vendorNotif.save();
    await userNotif.save();

    // Check if this is user's first booking and send first-time booking notification
    if (userid) {
      try {
        const previousBookingCount = await Booking.countDocuments({ userid: userid });
        if (previousBookingCount === 1) {
          // This is the first booking (current booking is the only one)
          const firstTimeNotification = new Notification({
            vendorId,
            userId: userid,
            bookingId: newBooking._id,
            title: "First-time Booking",
            message: `You're all set! Congratulations on your 1st booking with parkmywheels @ ${vendorName}`,
            vehicleType,
            vehicleNumber,
            createdAt: new Date(),
            read: false,
            sts,
            bookingtype: bookType,
            vendorname: vendorName,
            parkingDate,
            parkingTime,
            bookingdate: bookingDate,
            notificationdtime: `${bookingDate} ${bookingTime}`,
            schedule: `${parkingDate} ${parkingTime}`,
            status,
          });
          await firstTimeNotification.save();
          // (debug log removed)

          // Send FCM notification for first-time booking
          const user = await userModel.findOne({ uuid: userid }, { userfcmTokens: 1 });
          if (user?.userfcmTokens?.length > 0) {
            const firstTimeFcmMessage = {
              notification: {
                title: "First-time Booking",
                body: `You're all set! Congratulations on your 1st booking with parkmywheels @ ${vendorName}`,
              },
              data: {
                bookingId: newBooking._id.toString(),
                vehicleType,
                type: "first_booking",
              },
              android: { notification: { sound: "default", priority: "high" } },
              apns: { payload: { aps: { sound: "default" } } },
            };
            const invalidTokens = [];
            for (const token of user.userfcmTokens) {
              try {
                await admin.messaging().send({ ...firstTimeFcmMessage, token });
              } catch (error) {
                if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                  invalidTokens.push(token);
                }
              }
            }
            if (invalidTokens.length > 0) {
              await userModel.updateOne(
                { uuid: userid },
                { $pull: { userfcmTokens: { $in: invalidTokens } } }
              );
            }
          }
        }
      } catch (firstTimeErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error sending first-time booking notification:`, firstTimeErr);
      }
    }

    // Send GST Invoice Ready Notification for subscription bookings
    if (isSubscriptionSts(sts)) {
      try {
        await sendInvoiceReadyNotification(newBooking, newBooking._id);
      } catch (invoiceErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error sending invoice notification after subscription booking creation:`, invoiceErr);
      }
    }

    // Step 4: Define FCM payloads
    const vendorNotificationMessage = {
      notification: {
        title: "New Booking Received",
        body: `New booking from ${personName} for ${parkingDate} at ${parkingTime}`,
      },
      android: { notification: { sound: "default", priority: "high" } },
      apns: { payload: { aps: { sound: "default" } } },
    };

    const userNotificationMessage = {
      notification: {
        title: "Booking Confirmed",
        body: `Booking with ${vendorName} confirmed for ${parkingDate} at ${parkingTime}`,
      },
      android: { notification: { sound: "default", priority: "high" } },
      apns: { payload: { aps: { sound: "default" } } },
    };

    // Step 5: Send Vendor Notifications via FCM
    const vendorFcmTokens = vendorData.fcmTokens || [];
    const vendorInvalidTokens = [];

    if (vendorFcmTokens.length) {
      const vendorPromises = vendorFcmTokens.map(async (token) => {
        try {
          await admin.messaging().send({ ...vendorNotificationMessage, token });
        } catch (error) {
          if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
            vendorInvalidTokens.push(token);
          }
        }
      });
      await Promise.all(vendorPromises);
      if (vendorInvalidTokens.length) {
        await vendorModel.updateOne(
          { _id: vendorId },
          { $pull: { fcmTokens: { $in: vendorInvalidTokens } } }
        );
      }
    }

    // Step 6: Send User Notifications via FCM
    const user = await userModel.findOne({ uuid: userid }, { userfcmTokens: 1 });
    if (user) {
      const userFcmTokens = user.userfcmTokens || [];
      const userInvalidTokens = [];

      if (userFcmTokens.length) {
        const userPromises = userFcmTokens.map(async (token) => {
          try {
            await admin.messaging().send({ ...userNotificationMessage, token });
          } catch (error) {
            if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
              userInvalidTokens.push(token);
            }
          }
        });
        await Promise.all(userPromises);
        if (userInvalidTokens.length) {
          await userModel.updateOne(
            { uuid: userid },
            { $pull: { userfcmTokens: { $in: userInvalidTokens } } }
          );
        }
      }
    }

    // Step 7: Send SMS for subscription bookings
    if (mobileNumber && isSubscriptionSts(sts)) {
      let cleanedMobile = mobileNumber.replace(/[^0-9]/g, "");
      if (cleanedMobile.length === 10) {
        cleanedMobile = "91" + cleanedMobile;
      }

      // 1️⃣ First subscription SMS - REMOVED as requested
      // const smsText1 = `Dear ${personName}, ${hour || "30 days"} Parking subscription for ${vehicleNumber} from ${parkingDate} to ${subscriptionEndDate || ""} at ${vendorName} is confirmed. Fees paid: ${amount}. View invoice on ParkMyWheels app.`;
      // const dltTemplateId1 = process.env.VISPL_TEMPLATE_ID_SUBSCRIPTION || "YOUR_SUBSCRIPTION_TEMPLATE_ID";
      // await sendSMS(cleanedMobile, smsText1, dltTemplateId1);

      // 2️⃣ Second subscription receipt SMS
      const smsText2 = `Dear ${personName}, your monthly parking subscription confirmed. Period ${parkingDate} to ${subscriptionEndDate || ""} at location ${vendorName}. Fees paid ${amount}. Transaction ID ${newBooking._id}. Download invoice from ParkMyWheels app. Issued by ParkMyWheels-Smart Parking Made Easy.`;
      const dltTemplateId2 = process.env.VISPL_TEMPLATE_SUNRECEIPT || "1007109197298830403";
      await sendSMS(cleanedMobile, smsText2, dltTemplateId2);
    }

    // Log Activity for Vendor Creation
    const { logActivity } = require("../../../utils/activityLogger");
    await logActivity({
      req,
      actor: { vendorId: newBooking.vendorId },
      actorType: "VENDOR",
      action: "CREATE_BOOKING",
      resourceType: "BOOKING",
      resourceId: newBooking._id,
      details: {
        amount: newBooking.amount,
        vehicleNumber: newBooking.vehicleNumber,
        type: "live"
      }
    });

    // ✅ Response
    res.status(200).json({
      message: "Booking created successfully",
      bookingId: newBooking._id,
      otp,
      bookType,
      sts,
    });

  } catch (error) {
    console.error("Error creating booking:", error);
    res.status(500).json({ error: error.message });
  }
};

// 📦 Common SMS sender
async function sendSMS(to, text, dltContentId) {
  const smsParams = {
    username: process.env.VISPL_USERNAME || "Vayusutha.trans",
    password: process.env.VISPL_PASSWORD || "pdizP",
    unicode: "false",
    from: process.env.VISPL_SENDER_ID || "PRMYWH",
    to,
    text,
    dltContentId,
  };

  try {
    const smsResponse = await axios.get("https://pgapi.vispl.in/fe/api/v1/send", {
      params: smsParams,
      paramsSerializer: (params) => qs.stringify(params, { encode: true }),
      headers: { "User-Agent": "Mozilla/5.0 (Node.js)" },
    });

    // (debug log removed)
  } catch (err) {
    console.error("📛 SMS sending error:", err.message || err);
  }
}

exports.userupdateCancelBooking = async (req, res) => {
  try {
    const { id } = req.params;
    // (debug log removed)

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(400).json({ success: false, message: "Booking not found" });
    }

    const cancelledDate = moment().format("DD-MM-YYYY");
    const cancelledTime = moment().format("hh:mm A");

    const updatedBooking = await Booking.findByIdAndUpdate(
      id,
      {
        status: "Cancelled",
        cancelledStatus: "NoShow",
        cancelledDate,
        cancelledTime
      },
      { new: true }
    );

    // Notification to Vendor: "[Customer Name] has cancelled their booking for [Date & Time]."
    const newNotificationForVendor = new Notification({
      vendorId: booking.vendorId,
      userId: booking.userid,
      bookingId: updatedBooking._id,
      title: "Booking Cancelled by Customer",
      message: `${booking.personName || "A customer"} has cancelled their booking for ${booking.bookingDate || cancelledDate} at ${booking.bookingTime || cancelledTime}.`,
      vehicleType: updatedBooking.vehicleType,
      vehicleNumber: updatedBooking.vehicleNumber,
      sts: updatedBooking.sts,
      createdAt: new Date(),
      read: false,
    });

    await newNotificationForVendor.save();

    // Send notification to vendor via FCM
    const vendorData = await vendorModel.findById(booking.vendorId, { fcmTokens: 1 });
    const fcmTokens = vendorData?.fcmTokens || [];

    if (fcmTokens.length > 0) {
      const invalidTokens = [];

      const promises = fcmTokens.map(async (token) => {
        try {
          const response = await admin.messaging().send({
            token: token,
            notification: {
              title: "Booking Cancelled by Customer",
              body: `${booking.personName || "A customer"} has cancelled their booking for ${booking.bookingDate || cancelledDate} at ${booking.bookingTime || cancelledTime}.`,
            },
            data: {
              bookingId: updatedBooking._id.toString(),
              vehicleType: updatedBooking.vehicleType,
            },
          });
          // (debug log removed)
        } catch (error) {
          console.error(`Error sending notification to token: ${token}`, error);
          if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
            invalidTokens.push(token);
          }
        }
      });

      await Promise.all(promises);

      if (invalidTokens.length > 0) {
        await vendorModel.updateOne(
          { _id: booking.vendorId },
          { $pull: { fcmTokens: { $in: invalidTokens } } }
        );
        // (debug log removed)
      }
    } else {
      // (debug log removed)
    }

    res.status(200).json({
      success: true,
      message: "Booking cancelled successfully",
      data: updatedBooking,
    });
  } catch (error) {
    // (debug log removed)
    res.status(500).json({ success: false, message: error.message });
  }
};
exports.updateApproveBooking = async (req, res) => {
  try {
    // (debug log removed)
    const { id } = req.params;
    const { approvedDate, approvedTime } = req.body; // Get manual values from request

    if (!approvedDate || !approvedTime) {
      return res.status(400).json({ success: false, message: "Approved date and time are required" });
    }

    const booking = await Booking.findById(id).populate('vendorId', 'vendorName');
    if (!booking) {
      return res.status(400).json({ success: false, message: "Booking not found" });
    }

    if (booking.status !== "PENDING") {
      return res.status(400).json({ success: false, message: "Only pending bookings can be approved" });
    }

    // (debug log removed)
    const updatedBooking = await Booking.findByIdAndUpdate(
      id,
      {
        status: "Approved",
        approvedDate,
        approvedTime
      },
      { new: true }
    );

    // Prepare and save user notification to Notification collection
    const userNotification = new Notification({
      vendorId: booking.vendorId._id,
      userId: booking.userid, // Store user's UUID as string
      bookingId: booking._id,
      title: "Booking Approved",
      message: `Your booking with ${booking.vendorName} has been approved for ${approvedDate} at ${approvedTime}`,
      vehicleType: booking.vehicleType,
      vehicleNumber: booking.vehicleNumber,
      createdAt: new Date(),
      notificationdtime: `${approvedDate} ${approvedTime}`,
      read: false,
    });

    await userNotification.save();
    // (debug log removed)

    // Prepare FCM notification message for user
    const userNotificationMessage = {
      notification: {
        title: "Booking Approved",
        body: `Your booking with ${booking.vendorName} has been approved for ${approvedDate} at ${approvedTime}`,
      },
      data: {
        bookingId: booking._id.toString(),
        vehicleType: booking.vehicleType,
      },
      android: {
        notification: {
          sound: 'default',
          priority: 'high',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            // badge: 0,
          },
        },
      },
    };

    // Send notification to user
    let sentToUserByUuid = false;
    const user = await userModel.findOne({ uuid: booking.userid }, { userfcmTokens: 1 });
    if (user) {
      const userFcmTokens = user.userfcmTokens || [];
      const userInvalidTokens = [];

      if (userFcmTokens.length > 0) {
        sentToUserByUuid = true;
        const userPromises = userFcmTokens.map(async (token) => {
          try {
            const message = { ...userNotificationMessage, token };
            const response = await admin.messaging().send(message);
            // (debug log removed)
          } catch (error) {
            console.error(`❌ Error sending to user token: ${token}`, error);
            if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
              userInvalidTokens.push(token);
            }
          }
        });

        await Promise.all(userPromises);

        if (userInvalidTokens.length > 0) {
          await userModel.updateOne(
            { uuid: booking.userid },
            { $pull: { userfcmTokens: { $in: userInvalidTokens } } }
          );
          // (debug log removed)
        }
      } else {
        // (debug log removed)
      }
    } else {
      // (debug log removed)
    }

    // Fallback: match by mobile number OR vehicle number and send notification
    if (!sentToUserByUuid) {
      try {
        const rawMobile = booking.mobileNumber || '';
        const cleanedMobile = String(rawMobile).replace(/\D/g, '');

        // Find users by mobile number OR vehicle number
        const matchedUsers = await userModel.find({
          $or: [
            { userMobile: cleanedMobile },
            { vehicleNumber: booking.vehicleNumber }
          ]
        }, { userfcmTokens: 1 });

        if (matchedUsers && matchedUsers.length > 0) {
          // Collect all FCM tokens from matched users
          const allUserTokens = [];
          const userTokenMap = new Map(); // To track which tokens belong to which user

          matchedUsers.forEach(user => {
            if (user.userfcmTokens?.length > 0) {
              user.userfcmTokens.forEach(token => {
                allUserTokens.push(token);
                userTokenMap.set(token, user._id);
              });
            }
          });

          if (allUserTokens.length > 0) {
            const fallbackInvalidTokens = [];
            const fallbackPromises = allUserTokens.map(async (token) => {
              try {
                const message = { ...userNotificationMessage, token };
                const response = await admin.messaging().send(message);
                // (debug log removed)
              } catch (error) {
                console.error(`Error sending fallback notification to token: ${token}`, error);
                if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
                  fallbackInvalidTokens.push(token);
                }
              }
            });

            await Promise.all(fallbackPromises);

            // Remove invalid tokens from respective users
            if (fallbackInvalidTokens.length > 0) {
              const userUpdatePromises = [];
              const tokensByUser = new Map();

              // Group invalid tokens by user
              fallbackInvalidTokens.forEach(token => {
                const userId = userTokenMap.get(token);
                if (userId) {
                  if (!tokensByUser.has(userId)) {
                    tokensByUser.set(userId, []);
                  }
                  tokensByUser.get(userId).push(token);
                }
              });

              // Update each user to remove their invalid tokens
              for (const [userId, tokens] of tokensByUser) {
                userUpdatePromises.push(
                  userModel.updateOne(
                    { _id: userId },
                    { $pull: { userfcmTokens: { $in: tokens } } }
                  )
                );
              }

              await Promise.all(userUpdatePromises);
              // (debug log removed)
            }
          } else {
            // (debug log removed)
          }
        } else {
          // (debug log removed)
        }
      } catch (fallbackErr) {
        console.error("Fallback mobile/vehicle notification error:", fallbackErr);
      }
    }

    res.status(200).json({
      success: true,
      message: "Booking approved successfully",
      data: updatedBooking,
    });
  } catch (error) {
    // (debug log removed)
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateCancelBooking = async (req, res) => {
  try {
    // (debug log removed)
    const { id } = req.params;

    const booking = await Booking.findById(id).populate('vendorId', 'vendorName');
    if (!booking) {
      return res.status(400).json({ success: false, message: "Booking not found" });
    }

    if (booking.status !== "PENDING") {
      return res.status(400).json({ success: false, message: "Only pending bookings can be cancelled" });
    }

    const cancelledDate = moment().format("DD-MM-YYYY");
    const cancelledTime = moment().format("hh:mm A");

    // (debug log removed)

    const updatedBooking = await Booking.findByIdAndUpdate(
      id,
      {
        status: "Cancelled",
        cancelledDate,
        cancelledTime
      },
      { new: true }
    );

    // Save user notification in Notification collection
    const userNotification = new Notification({
      vendorId: booking.vendorId._id,
      userId: booking.userid,
      bookingId: booking._id,
      title: "Booking Cancelled",
      message: `Your booking with ${booking.vendorId.vendorName} has been cancelled on ${cancelledDate} at ${cancelledTime}`,
      vehicleType: booking.vehicleType,
      vehicleNumber: booking.vehicleNumber,
      createdAt: new Date(),
      notificationdtime: `${cancelledDate} ${cancelledTime}`,
      read: false,
    });

    await userNotification.save();
    // (debug log removed)

    // Prepare FCM message
    const userNotificationMessage = {
      notification: {
        title: "Booking Cancelled",
        body: `Your booking with ${booking.vendorId.vendorName} has been cancelled.`,
      },
      data: {
        bookingId: booking._id.toString(),
        vehicleType: booking.vehicleType,
      },
      android: {
        notification: {
          sound: 'default',
          priority: 'high',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            // badge: 0,
          },
        },
      },
    };

    let sentToUserByUuid = false;
    const user = await userModel.findOne({ uuid: booking.userid }, { userfcmTokens: 1 });
    if (user) {
      const userFcmTokens = user.userfcmTokens || [];
      const userInvalidTokens = [];

      if (userFcmTokens.length > 0) {
        sentToUserByUuid = true;
        const userPromises = userFcmTokens.map(async (token) => {
          try {
            const message = { ...userNotificationMessage, token };
            const response = await admin.messaging().send(message);
            // (debug log removed)
          } catch (error) {
            console.error(`❌ Error sending to token: ${token}`, error);
            if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
              userInvalidTokens.push(token);
            }
          }
        });

        await Promise.allSettled(userPromises);

        if (userInvalidTokens.length > 0) {
          await userModel.updateOne(
            { uuid: booking.userid },
            { $pull: { userfcmTokens: { $in: userInvalidTokens } } }
          );
          // (debug log removed)
        }
      } else {
        // (debug log removed)
      }
    } else {
      // (debug log removed)
    }

    // Fallback: match by mobile number OR vehicle number and send notification
    if (!sentToUserByUuid) {
      try {
        const rawMobile = booking.mobileNumber || '';
        const cleanedMobile = String(rawMobile).replace(/\D/g, '');

        // Find users by mobile number OR vehicle number
        const matchedUsers = await userModel.find({
          $or: [
            { userMobile: cleanedMobile },
            { vehicleNumber: booking.vehicleNumber }
          ]
        }, { userfcmTokens: 1 });

        if (matchedUsers && matchedUsers.length > 0) {
          // Collect all FCM tokens from matched users
          const allUserTokens = [];
          const userTokenMap = new Map(); // To track which tokens belong to which user

          matchedUsers.forEach(user => {
            if (user.userfcmTokens?.length > 0) {
              user.userfcmTokens.forEach(token => {
                allUserTokens.push(token);
                userTokenMap.set(token, user._id);
              });
            }
          });

          if (allUserTokens.length > 0) {
            const fallbackInvalidTokens = [];
            const fallbackPromises = allUserTokens.map(async (token) => {
              try {
                const message = { ...userNotificationMessage, token };
                const response = await admin.messaging().send(message);
                // (debug log removed)
              } catch (error) {
                console.error(`Error sending fallback cancellation to token: ${token}`, error);
                if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
                  fallbackInvalidTokens.push(token);
                }
              }
            });

            await Promise.allSettled(fallbackPromises);

            // Remove invalid tokens from respective users
            if (fallbackInvalidTokens.length > 0) {
              const userUpdatePromises = [];
              const tokensByUser = new Map();

              // Group invalid tokens by user
              fallbackInvalidTokens.forEach(token => {
                const userId = userTokenMap.get(token);
                if (userId) {
                  if (!tokensByUser.has(userId)) {
                    tokensByUser.set(userId, []);
                  }
                  tokensByUser.get(userId).push(token);
                }
              });

              // Update each user to remove their invalid tokens
              for (const [userId, tokens] of tokensByUser) {
                userUpdatePromises.push(
                  userModel.updateOne(
                    { _id: userId },
                    { $pull: { userfcmTokens: { $in: tokens } } }
                  )
                );
              }

              await Promise.all(userUpdatePromises);
              // (debug log removed)
            }
          } else {
            // (debug log removed)
          }
        } else {
          // (debug log removed)
        }
      } catch (fallbackErr) {
        console.error("Fallback mobile/vehicle cancellation notification error:", fallbackErr);
      }
    }

    res.status(200).json({
      success: true,
      message: "Booking cancelled successfully",
      data: updatedBooking,
    });
  } catch (error) {
    console.log("err", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getNotificationsByVendor = async (req, res) => {
  try {
    const { vendorId } = req.params;

    const notifications = await Notification.find({ vendorId }).sort({ createdAt: -1 });
    const advNotifications = await advNotification.find({ vendorId: vendorId });
    const helpAndSupports = await VendorHelpSupport.find({ vendorid: vendorId });
    const bankAccountNotifications = await bankApprovalSchema.find({ vendorId: vendorId });

    if (!notifications || notifications.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No notifications found",
      });
    }

    res.status(200).json({
      success: true,
      count: notifications.length,
      notifications,
      advNotifications,
      helpAndSupports,
      bankAccountNotifications,
    });
  } catch (error) {
    console.error("Error fetching notifications:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateApprovedCancelBooking = async (req, res) => {
  try {
    console.log("BOOKING ID", req.params);
    const { id } = req.params;

    const booking = await Booking.findById(id).populate('vendorId', 'vendorName');
    if (!booking) {
      return res.status(400).json({ success: false, message: "Booking not found" });
    }

    if (booking.status !== "Approved") {
      return res.status(400).json({ success: false, message: "Only approved bookings can be cancelled" });
    }

    const cancelledDate = moment().format("DD-MM-YYYY");
    const cancelledTime = moment().format("hh:mm A");

    const updatedBooking = await Booking.findByIdAndUpdate(
      id,
      {
        status: "Cancelled",
        cancelledDate,
        cancelledTime
      },
      { new: true }
    );

    // Save user notification to DB
    const userNotification = new Notification({
      vendorId: booking.vendorId._id,
      userId: booking.userid,
      bookingId: booking._id,
      title: "Booking Cancelled",
      message: `Your  booking at ${booking.vendorName}  has been cancelled by the vendor."`,
      vehicleType: booking.vehicleType,
      vehicleNumber: booking.vehicleNumber,
      createdAt: new Date(),
      notificationdtime: `${cancelledDate} ${cancelledTime}`,
      read: false,
    });

    await userNotification.save();
    console.log("User cancellation notification saved:", userNotification);

    // Prepare FCM message
    const userNotificationMessage = {
      notification: {
        title: "Booking Cancelled",
        body: `Your  booking at ${booking.vendorName}  has been cancelled by the vendor."`,
      },
      data: {
        bookingId: booking._id.toString(),
        vehicleType: booking.vehicleType,
      },
      android: {
        notification: {
          sound: 'default',
          priority: 'high',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            // badge: 0,
          },
        },
      },
    };

    // Send push notification
    let sentToUserByUuid = false;
    const user = await userModel.findOne({ uuid: booking.userid }, { userfcmTokens: 1 });
    if (user) {
      const userFcmTokens = user.userfcmTokens || [];
      const userInvalidTokens = [];

      if (userFcmTokens.length > 0) {
        sentToUserByUuid = true;
        const sendPromises = userFcmTokens.map(async (token) => {
          try {
            const message = { ...userNotificationMessage, token };
            const response = await admin.messaging().send(message);
            console.log(`✅ Cancelled notification sent to ${token}`, response);
          } catch (error) {
            console.error(`❌ Error sending to token: ${token}`, error);
            if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
              userInvalidTokens.push(token);
            }
          }
        });

        await Promise.allSettled(sendPromises);

        if (userInvalidTokens.length > 0) {
          await userModel.updateOne(
            { uuid: booking.userid },
            { $pull: { userfcmTokens: { $in: userInvalidTokens } } }
          );
          console.log("🧹 Removed invalid user tokens:", userInvalidTokens);
        }
      } else {
        // (debug log removed)
      }
    } else {
      // (debug log removed)
    }

    // Fallback: match by mobile number OR vehicle number and send notification
    if (!sentToUserByUuid) {
      try {
        const rawMobile = booking.mobileNumber || '';
        const cleanedMobile = String(rawMobile).replace(/\D/g, '');

        // Find users by mobile number OR vehicle number
        const matchedUsers = await userModel.find({
          $or: [
            { userMobile: cleanedMobile },
            { vehicleNumber: booking.vehicleNumber }
          ]
        }, { userfcmTokens: 1 });

        if (matchedUsers && matchedUsers.length > 0) {
          // Collect all FCM tokens from matched users
          const allUserTokens = [];
          const userTokenMap = new Map(); // To track which tokens belong to which user

          matchedUsers.forEach(user => {
            if (user.userfcmTokens?.length > 0) {
              user.userfcmTokens.forEach(token => {
                allUserTokens.push(token);
                userTokenMap.set(token, user._id);
              });
            }
          });

          if (allUserTokens.length > 0) {
            const fallbackInvalidTokens = [];
            const fallbackPromises = allUserTokens.map(async (token) => {
              try {
                const message = { ...userNotificationMessage, token };
                const response = await admin.messaging().send(message);
                console.log(`📲 Fallback (mobile/vehicle) cancelled notification sent to ${token}`, response);
              } catch (error) {
                console.error(`Error sending fallback cancelled notification to token: ${token}`, error);
                if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
                  fallbackInvalidTokens.push(token);
                }
              }
            });

            await Promise.allSettled(fallbackPromises);

            // Remove invalid tokens from respective users
            if (fallbackInvalidTokens.length > 0) {
              const userUpdatePromises = [];
              const tokensByUser = new Map();

              // Group invalid tokens by user
              fallbackInvalidTokens.forEach(token => {
                const userId = userTokenMap.get(token);
                if (userId) {
                  if (!tokensByUser.has(userId)) {
                    tokensByUser.set(userId, []);
                  }
                  tokensByUser.get(userId).push(token);
                }
              });

              // Update each user to remove their invalid tokens
              for (const [userId, tokens] of tokensByUser) {
                userUpdatePromises.push(
                  userModel.updateOne(
                    { _id: userId },
                    { $pull: { userfcmTokens: { $in: tokens } } }
                  )
                );
              }

              await Promise.all(userUpdatePromises);
              // (debug log removed)
            }
          } else {
            // (debug log removed)
          }
        } else {
          // (debug log removed)
        }
      } catch (fallbackErr) {
        console.error("Fallback mobile/vehicle cancelled notification error:", fallbackErr);
      }
    }

    res.status(200).json({
      success: true,
      message: "Booking cancelled successfully",
      data: updatedBooking,
    });
  } catch (error) {
    console.log("err", error);
    res.status(500).json({ success: false, message: error.message });
  }
};


exports.allowParking = async (req, res) => {
  try {
    console.log("BOOKING ID", req.params);
    const { id } = req.params;
    const { parkedDate, parkedTime } = req.body; // Get date and time from frontend

    // Validate if date and time are provided
    if (!parkedDate || !parkedTime) {
      return res.status(400).json({
        success: false,
        message: "Parked date and parked time are required",
      });
    }

    // Find the booking and populate vendor details
    const booking = await Booking.findById(id).populate('vendorId', 'vendorName');
    if (!booking) {
      return res.status(400).json({ success: false, message: "Booking not found" });
    }

    // Check if the booking is in Approved status
    if (booking.status !== "Approved") {
      return res.status(400).json({ success: false, message: "Only Approved bookings are allowed for parking" });
    }

    // Update the booking status to PARKED
    const updatedBooking = await Booking.findByIdAndUpdate(
      id,
      {
        status: "PARKED",
        parkedDate,
        parkedTime,
      },
      { new: true }
    );

    // Log Activity
    const { logActivity } = require("../../../utils/activityLogger");
    await logActivity({
      req,
      actor: { vendorId: booking.vendorId._id || booking.vendorId },
      actorType: "VENDOR", // Usually vendor allows parking
      action: "PARKING",
      resourceType: "BOOKING",
      resourceId: updatedBooking._id,
      details: {
        parkedDate,
        parkedTime,
        vehicleNumber: booking.vehicleNumber
      }
    });

    // Create a new notification for the customer
    const userNotification = new Notification({
      vendorId: booking.vendorId._id,
      userId: booking.userid,
      bookingId: updatedBooking._id,
      title: "Parking Started!",
      message: `Your parking time has begun at ${booking.vendorName || 'Parking Location'}.`,
      vehicleType: booking.vehicleType,
      vehicleNumber: booking.vehicleNumber,
      createdAt: new Date(),
      notificationdtime: `${parkedDate} ${parkedTime}`,
      read: false,
      sts: booking.sts,
      bookingtype: booking.bookType,
      vendorname: booking.vendorId.vendorName,
      parkingDate: parkedDate,
      parkingTime: parkedTime,
      status: updatedBooking.status,
    });

    await userNotification.save();
    console.log("Customer parking start notification saved:", userNotification);

    // Prepare FCM notification message for the customer
    const userNotificationMessage = {
      notification: {
        title: "Parking Started!",
        body: `Your parking time has begun at ${booking.vendorName || 'Parking Location'}.`,
      },
      data: {
        bookingId: updatedBooking._id.toString(),
        vehicleType: booking.vehicleType,
      },
      android: {
        notification: {
          sound: 'default',
          priority: 'high',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            // badge: 0,
          },
        },
      },
    };

    // Send push notification to the customer
    let sentToUserByUuid = false;
    const user = await userModel.findOne({ uuid: booking.userid }, { userfcmTokens: 1 });
    if (user) {
      const userFcmTokens = user.userfcmTokens || [];
      const userInvalidTokens = [];

      if (userFcmTokens.length > 0) {
        sentToUserByUuid = true;
        const userPromises = userFcmTokens.map(async (token) => {
          try {
            const message = { ...userNotificationMessage, token };
            const response = await admin.messaging().send(message);
            console.log(`✅ Customer parking start notification sent to ${token}`, response);
          } catch (error) {
            console.error(`❌ Error sending to customer token: ${token}`, error);
            if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
              userInvalidTokens.push(token);
            }
          }
        });

        await Promise.all(userPromises);

        // Remove invalid tokens if any
        if (userInvalidTokens.length > 0) {
          await userModel.updateOne(
            { uuid: booking.userid },
            { $pull: { userfcmTokens: { $in: userInvalidTokens } } }
          );
          console.log("🧹 Removed invalid customer tokens:", userInvalidTokens);
        }
      } else {
        // (debug log removed)
      }
    } else {
      // (debug log removed)
    }

    // Fallback: match by mobile number OR vehicle number and send notification
    if (!sentToUserByUuid) {
      try {
        const rawMobile = booking.mobileNumber || '';
        const cleanedMobile = String(rawMobile).replace(/\D/g, '');

        // Find users by mobile number OR vehicle number
        const matchedUsers = await userModel.find({
          $or: [
            { userMobile: cleanedMobile },
            { vehicleNumber: booking.vehicleNumber }
          ]
        }, { userfcmTokens: 1 });

        if (matchedUsers && matchedUsers.length > 0) {
          // Collect all FCM tokens from matched users
          const allUserTokens = [];
          const userTokenMap = new Map(); // To track which tokens belong to which user

          matchedUsers.forEach(user => {
            if (user.userfcmTokens?.length > 0) {
              user.userfcmTokens.forEach(token => {
                allUserTokens.push(token);
                userTokenMap.set(token, user._id);
              });
            }
          });

          if (allUserTokens.length > 0) {
            const fallbackInvalidTokens = [];
            const fallbackPromises = allUserTokens.map(async (token) => {
              try {
                const message = { ...userNotificationMessage, token };
                const response = await admin.messaging().send(message);
                console.log(`📲 Fallback (mobile/vehicle) parking started sent to ${token}`, response);
              } catch (error) {
                console.error(`Error sending fallback parking started to token: ${token}`, error);
                if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
                  fallbackInvalidTokens.push(token);
                }
              }
            });

            await Promise.all(fallbackPromises);

            // Remove invalid tokens from respective users
            if (fallbackInvalidTokens.length > 0) {
              const userUpdatePromises = [];
              const tokensByUser = new Map();

              // Group invalid tokens by user
              fallbackInvalidTokens.forEach(token => {
                const userId = userTokenMap.get(token);
                if (userId) {
                  if (!tokensByUser.has(userId)) {
                    tokensByUser.set(userId, []);
                  }
                  tokensByUser.get(userId).push(token);
                }
              });

              // Update each user to remove their invalid tokens
              for (const [userId, tokens] of tokensByUser) {
                userUpdatePromises.push(
                  userModel.updateOne(
                    { _id: userId },
                    { $pull: { userfcmTokens: { $in: tokens } } }
                  )
                );
              }

              await Promise.all(userUpdatePromises);
              // (debug log removed)
            }
          } else {
            // (debug log removed)
          }
        } else {
          // (debug log removed)
        }
      } catch (fallbackErr) {
        console.error("Fallback mobile/vehicle parking started notification error:", fallbackErr);
      }
    }

    // Send subscription notifications if booking is subscription with spaceid
    if (isSubscriptionSts(booking.sts)) {
      try {
        // Check if vendor has spaceid
        const vendorIdToFind = booking.vendorId._id || booking.vendorId;
        const vendor = await vendorModel.findOne({ _id: vendorIdToFind }, { spaceid: 1, vendorName: 1, fcmTokens: 1 });

        if (vendor && vendor.spaceid) {
          console.log("📧 Sending subscription notifications for spaceid booking at allowParking time");

          // Send subscription SMS messages
          if (booking.mobileNumber) {
            let cleanedMobile = booking.mobileNumber.replace(/[^0-9]/g, "");
            if (cleanedMobile.length === 10) {
              cleanedMobile = "91" + cleanedMobile;
            }

            // 1️⃣ First subscription SMS - REMOVED as requested
            // const smsText1 = `Dear ${booking.personName}, ${booking.hour || "30 days"} Parking subscription for ${booking.vehicleNumber} from ${booking.parkingDate} to ${booking.subsctiptionenddate || ""} at ${booking.vendorName || vendor.vendorName} is confirmed. Fees paid: ${booking.amount}. View invoice on ParkMyWheels app.`;
            // const dltTemplateId1 = process.env.VISPL_TEMPLATE_ID_SUBSCRIPTION || "YOUR_SUBSCRIPTION_TEMPLATE_ID";
            // await sendSMS(cleanedMobile, smsText1, dltTemplateId1);

            // 2️⃣ Second subscription receipt SMS
            const smsText2 = `Dear ${booking.personName}, your monthly parking subscription confirmed. Period ${booking.parkingDate} to ${booking.subsctiptionenddate || ""} at location ${booking.vendorName || vendor.vendorName}. Fees paid ${booking.amount}. Transaction ID ${booking.invoice || updatedBooking._id}. Download invoice from ParkMyWheels app. Issued by ParkMyWheels-Smart Parking Made Easy.`;
            const dltTemplateId2 = process.env.VISPL_TEMPLATE_SUNRECEIPT || "1007109197298830403";
            await sendSMS(cleanedMobile, smsText2, dltTemplateId2);
          }

          // Send invoice ready notification
          try {
            await sendInvoiceReadyNotification(updatedBooking, updatedBooking._id);
          } catch (invoiceErr) {
            console.error(`[${new Date().toISOString()}] ❌ Error sending invoice notification:`, invoiceErr);
          }

          // Send vendor notification (database)
          const vendorNotification = new Notification({
            vendorId: booking.vendorId._id || booking.vendorId,
            userId: booking.userid,
            bookingId: updatedBooking._id,
            title: "New Booking Received",
            message: `New booking received from ${booking.personName} for ${booking.parkingDate} at ${booking.parkingTime}`,
            vehicleType: booking.vehicleType,
            vehicleNumber: booking.vehicleNumber,
            createdAt: new Date(),
            read: false,
            sts: booking.sts,
            bookingtype: booking.bookType,
            otp: booking.otp?.toString() || "",
            vendorname: booking.vendorName || vendor.vendorName,
            parkingDate: booking.parkingDate,
            parkingTime: booking.parkingTime,
            bookingdate: booking.bookingDate,
            schedule: `${booking.parkingDate} ${booking.parkingTime}`,
            notificationdtime: `${booking.bookingDate} ${booking.bookingTime}`,
            status: booking.status,
          });
          await vendorNotification.save();

          // Send user notification (database) - booking confirmed
          const userBookingNotification = new Notification({
            vendorId: booking.vendorId._id || booking.vendorId,
            userId: booking.userid,
            bookingId: updatedBooking._id,
            title: "Booking Confirmed",
            message: `Your booking with ${booking.vendorName || vendor.vendorName} has been successfully confirmed for ${booking.parkingDate} at ${booking.parkingTime}`,
            vehicleType: booking.vehicleType,
            vehicleNumber: booking.vehicleNumber,
            createdAt: new Date(),
            read: false,
            sts: booking.sts,
            bookingtype: booking.bookType,
            otp: booking.otp?.toString() || "",
            vendorname: booking.vendorName || vendor.vendorName,
            parkingDate: booking.parkingDate,
            parkingTime: booking.parkingTime,
            bookingdate: booking.bookingDate,
            notificationdtime: `${booking.bookingDate} ${booking.bookingTime}`,
            schedule: `${booking.parkingDate} ${booking.parkingTime}`,
            status: booking.status,
          });
          await userBookingNotification.save();

          // Send FCM notification to vendor
          if (vendor.fcmTokens && vendor.fcmTokens.length > 0) {
            const sendFcmNotification = async (tokens, messageTemplate, model, idField, idType = '_id') => {
              const invalidTokens = [];
              const promises = tokens.map(async (token) => {
                try {
                  await admin.messaging().send({ ...messageTemplate, token });
                } catch (error) {
                  if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                    invalidTokens.push(token);
                  }
                }
              });
              await Promise.all(promises);
              if (invalidTokens.length > 0) {
                await model.updateOne(
                  { [idType]: idField },
                  { $pull: { fcmTokens: { $in: invalidTokens } } }
                );
              }
            };

            const vendorFcmMessage = {
              notification: { title: "New Booking Received", body: `New booking from ${booking.personName}` },
              android: { notification: { sound: "default", priority: "high" } },
              apns: { payload: { aps: { sound: "default" } } },
            };
            await sendFcmNotification(vendor.fcmTokens, vendorFcmMessage, vendorModel, booking.vendorId._id || booking.vendorId, '_id');
          }

          // Send FCM notification to user
          const user = await userModel.findOne({ uuid: booking.userid }, { userfcmTokens: 1 });
          if (user?.userfcmTokens?.length > 0) {
            const sendFcmNotification = async (tokens, messageTemplate, model, idField, idType = '_id') => {
              const invalidTokens = [];
              const promises = tokens.map(async (token) => {
                try {
                  await admin.messaging().send({ ...messageTemplate, token });
                } catch (error) {
                  if (error.errorInfo?.code === "messaging/registration-token-not-registered") {
                    invalidTokens.push(token);
                  }
                }
              });
              await Promise.all(promises);
              if (invalidTokens.length > 0) {
                await model.updateOne(
                  { [idType]: idField },
                  { $pull: { userfcmTokens: { $in: invalidTokens } } }
                );
              }
            };

            const userFcmMessage = {
              notification: { title: "Booking Confirmed", body: `Your booking with ${booking.vendorName || vendor.vendorName} is confirmed` },
              data: { bookingId: updatedBooking._id.toString(), vehicleType: booking.vehicleType },
              android: { notification: { sound: "default", priority: "high" } },
              apns: { payload: { aps: { sound: "default" } } },
            };
            await sendFcmNotification(user.userfcmTokens, userFcmMessage, userModel, booking.userid, 'uuid');
          }
        }
      } catch (subscriptionNotifErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error sending subscription notifications at allowParking:`, subscriptionNotifErr);
      }
    }

    // Send response
    res.status(200).json({
      success: true,
      message: "Vehicle Parked Successfully",
      data: updatedBooking,
    });
  } catch (error) {
    console.error("Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.directallowParking = async (req, res) => {
  try {
    console.log("BOOKING ID", req.params);
    const { id } = req.params;
    const { parkedDate, parkedTime } = req.body; // Get date and time from frontend

    // Validate if date and time are provided
    if (!parkedDate || !parkedTime) {
      return res.status(400).json({
        success: false,
        message: "Parked date and parked time are required",
      });
    }

    // Find the booking and populate vendor details
    const booking = await Booking.findById(id).populate('vendorId', 'vendorName');
    if (!booking) {
      return res.status(400).json({ success: false, message: "Booking not found" });
    }



    // Update the booking status to PARKED
    const updatedBooking = await Booking.findByIdAndUpdate(
      id,
      {
        status: "PARKED",
        parkedDate,
        parkedTime,
      },
      { new: true }
    );

    // Log Activity
    const { logActivity } = require("../../../utils/activityLogger");
    await logActivity({
      req,
      actor: { vendorId: booking.vendorId._id || booking.vendorId },
      actorType: "VENDOR", // Usually vendor allows parking
      action: "PARKING",
      resourceType: "BOOKING",
      resourceId: updatedBooking._id,
      details: {
        parkedDate,
        parkedTime,
        vehicleNumber: booking.vehicleNumber
      }
    });

    // Create a new notification for the customer
    const userNotification = new Notification({
      vendorId: booking.vendorId._id,
      userId: booking.userid,
      bookingId: updatedBooking._id,
      title: "Parking Started!",
      message: `Your parking time has begun at ${booking.vendorName || 'Parking Location'}.`,
      vehicleType: booking.vehicleType,
      vehicleNumber: booking.vehicleNumber,
      createdAt: new Date(),
      notificationdtime: `${parkedDate} ${parkedTime}`,
      read: false,
      sts: booking.sts,
      bookingtype: booking.bookType,
      vendorname: booking.vendorId.vendorName,
      parkingDate: parkedDate,
      parkingTime: parkedTime,
      status: updatedBooking.status,
    });

    await userNotification.save();
    console.log("Customer parking start notification saved:", userNotification);

    // Prepare FCM notification message for the customer
    const userNotificationMessage = {
      notification: {
        title: "Parking Started!",
        body: `Your parking time has begun at ${booking.vendorName || 'Parking Location'}.`,
      },
      data: {
        bookingId: updatedBooking._id.toString(),
        vehicleType: booking.vehicleType,
      },
      android: {
        notification: {
          sound: 'default',
          priority: 'high',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            // badge: 0,
          },
        },
      },
    };

    // Send push notification to the customer
    let sentToUserByUuid = false;
    const user = await userModel.findOne({ uuid: booking.userid }, { userfcmTokens: 1 });
    if (user) {
      const userFcmTokens = user.userfcmTokens || [];
      const userInvalidTokens = [];

      if (userFcmTokens.length > 0) {
        sentToUserByUuid = true;
        const userPromises = userFcmTokens.map(async (token) => {
          try {
            const message = { ...userNotificationMessage, token };
            const response = await admin.messaging().send(message);
            console.log(`✅ Customer parking start notification sent to ${token}`, response);
          } catch (error) {
            console.error(`❌ Error sending to customer token: ${token}`, error);
            if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
              userInvalidTokens.push(token);
            }
          }
        });

        await Promise.all(userPromises);

        // Remove invalid tokens if any
        if (userInvalidTokens.length > 0) {
          await userModel.updateOne(
            { uuid: booking.userid },
            { $pull: { userfcmTokens: { $in: userInvalidTokens } } }
          );
          console.log("🧹 Removed invalid customer tokens:", userInvalidTokens);
        }
      } else {
        // (debug log removed)
      }
    } else {
      // (debug log removed)
    }

    // Fallback: match by mobile number and send notification
    if (!sentToUserByUuid) {
      try {
        const rawMobile = booking.mobileNumber || '';
        const cleanedMobile = String(rawMobile).replace(/\D/g, '');
        if (cleanedMobile) {
          const matchedUserByMobile = await userModel.findOne({ userMobile: cleanedMobile }, { userfcmTokens: 1 });
          if (matchedUserByMobile && matchedUserByMobile.userfcmTokens?.length > 0) {
            const fallbackInvalidTokens = [];
            const fallbackPromises = matchedUserByMobile.userfcmTokens.map(async (token) => {
              try {
                const message = { ...userNotificationMessage, token };
                const response = await admin.messaging().send(message);
                console.log(`📲 Fallback (mobile) parking started sent to ${token}`, response);
              } catch (error) {
                console.error(`Error sending fallback (mobile) parking started to token: ${token}`, error);
                if (error.errorInfo?.code === 'messaging/registration-token-not-registered') {
                  fallbackInvalidTokens.push(token);
                }
              }
            });

            await Promise.all(fallbackPromises);

            if (fallbackInvalidTokens.length > 0) {
              await userModel.updateOne(
                { userMobile: cleanedMobile },
                { $pull: { userfcmTokens: { $in: fallbackInvalidTokens } } }
              );
              // (debug log removed)
            }
          } else {
            // (debug log removed)
          }
        }
      } catch (fallbackErr) {
        console.error("Fallback mobile parking started notification error:", fallbackErr);
      }
    }

    // Send response
    res.status(200).json({
      success: true,
      message: "Vehicle Parked Successfully",
      data: updatedBooking,
    });
  } catch (error) {
    console.error("Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};


exports.getBookingsByVendorId = async (req, res) => {
  try {
    const { id } = req.params;

    const bookings = await Booking.find({ vendorId: id });

    if (!bookings || bookings.length === 0) {
      return res.status(400).json({ message: "No bookings found for this vendor" });
    }
    res.status(200).json({ bookings });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getBookingsByVehicleType = async (req, res) => {
  try {
    const { id, vehicleType } = req.params;

    const [bookings, vendor] = await Promise.all([
      Booking.find({ vendorId: id, vehicleType }).lean(),
      vendorModel.findById(id, { maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1 }).lean()
    ]);

    if (!bookings || bookings.length === 0) {
      return res.status(400).json({ message: "No bookings found" });
    }

    const sanitized = (bookings || []).map(b => {
      if (!isPassOrSubscriptionBooking(b) && vendor) {
        const rawAmt = parseFloat(b.amount) || 0;
        const capped = applyMaxCap(rawAmt, b.vehicleType, vendor);
        if (rawAmt > capped && capped > 0) {
          const rawTotal = parseFloat(b.totalamout) || 0;
          return {
            ...b,
            amount: capped.toFixed(2),
            totalamout: rawTotal > 0 ? (rawTotal - (rawAmt - capped)).toFixed(2) : capped.toFixed(2)
          };
        }
      }
      return b;
    });

    res.status(200).json({ bookings: sanitized });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getOnParkingBookingsByVehicleType = async (req, res) => {
  try {
    const { id, vehicleType } = req.params;
    const [bookings, vendor] = await Promise.all([
      Booking.find({
        vendorId: id,
        vehicleType,
        status: { $in: ['PARKED', 'Parked', 'Booked', 'BOOKED'] }
      }).lean(),
      vendorModel.findById(id, { maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1 }).lean()
    ]);
    if (!bookings || bookings.length === 0) {
      return res.status(400).json({ message: "No bookings found" });
    }

    const sanitized = (bookings || []).map(b => {
      if (!isPassOrSubscriptionBooking(b) && vendor) {
        const rawAmt = parseFloat(b.amount) || 0;
        const capped = applyMaxCap(rawAmt, b.vehicleType, vendor);
        if (rawAmt > capped && capped > 0) {
          const rawTotal = parseFloat(b.totalamout) || 0;
          return {
            ...b,
            amount: capped.toFixed(2),
            totalamout: rawTotal > 0 ? (rawTotal - (rawAmt - capped)).toFixed(2) : capped.toFixed(2)
          };
        }
      }
      return b;
    });

    res.status(200).json({ bookings: sanitized });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getCompletedBookingsByVehicleType = async (req, res) => {
  try {
    const { id, vehicleType } = req.params;
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const todayStr = `${day}-${month}-${year}`;
    const [bookings, vendor] = await Promise.all([
      Booking.find({
        vendorId: id,
        vehicleType,
        status: { $regex: /^COMPLETED$/i },
        exitvehicledate: todayStr
      }).lean(),
      vendorModel.findById(id, { maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1 }).lean()
    ]);
    if (!bookings || bookings.length === 0) {
      return res.status(400).json({ message: "No bookings found" });
    }
    const sanitized = (bookings || []).map(b => {
      if (!isPassOrSubscriptionBooking(b) && vendor) {
        const rawAmt = parseFloat(b.amount) || 0;
        const capped = applyMaxCap(rawAmt, b.vehicleType, vendor);
        if (rawAmt > capped && capped > 0) {
          const rawTotal = parseFloat(b.totalamout) || 0;
          return {
            ...b,
            amount: capped.toFixed(2),
            totalamout: rawTotal > 0 ? (rawTotal - (rawAmt - capped)).toFixed(2) : capped.toFixed(2)
          };
        }
      }
      return b;
    });
    res.status(200).json({ bookings: sanitized });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.calculateExitCharges = async (req, res) => {
  try {
    const { id } = req.params;

    // Parallel fetch: booking (lean, projected) + GST fee
    const [booking, gstFeeData] = await Promise.all([
      Booking.findById(id, {
        vendorId: 1, userid: 1, vehicleType: 1, sts: 1, bookType: 1,
        parkedDate: 1, parkedTime: 1, parkingDate: 1, parkingTime: 1,
        amount: 1, discountAmount: 1, selectedMinChargeType: 1, selectedMinChargeHours: 1, selectedMinChargeAmount: 1, allCharges: 1, invoiceid: 1, status: 1,
        isValet: 1, valetCharge: 1
      }).lean(),
      Gstfee.findOne({}, { gst: 1, handlingfee: 1 }).lean()
    ]);

    if (!booking) {
      return res.status(404).json({ success: false, error: 'Booking not found' });
    }

    const vendor = await vendorModel.findById(booking.vendorId, {
      platformfee: 1, customerplatformfee: 1, maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1
    }).lean();

    const vehicleType = booking.vehicleType || '';
    const vehicleCharges = (booking.allCharges || []).filter(c => c.category === vehicleType);

    const isCustomer = !!(booking.userid && booking.userid.trim());
    const gstPct = parseFloat(gstFeeData?.gst || '0') || 0;
    const handlingFeeAmt = parseFloat(gstFeeData?.handlingfee || '0') || 0;
    const pfPct = Math.ceil(
      parseFloat(isCustomer ? (vendor?.customerplatformfee || '0') : (vendor?.platformfee || '0')) || 0
    );

    const vType = (vehicleType || '').toLowerCase();
    let maxCap = 0;
    if (!isPassOrSubscriptionBooking(booking)) {
      if (vType.includes('bike')) maxCap = parseFloat(vendor?.maxBikeAmount) || 0;
      else if (vType.includes('car')) maxCap = parseFloat(vendor?.maxCarAmount) || 0;
      else maxCap = parseFloat(vendor?.maxOthersAmount) || 0;
    }

    res.status(200).json({
      success: true,
      parkedDate: booking.parkedDate || booking.parkingDate || '',
      parkedTime: booking.parkedTime || booking.parkingTime || '',
      invoiceid: booking.invoiceid || '',
      sts: booking.sts || '',
      bookType: booking.bookType || '',
      vehicleType,
      amount: booking.amount || '0',
      discountAmount: booking.discountAmount || '0',
      selectedMinChargeType: booking.selectedMinChargeType || '',
      selectedMinChargeHours: booking.selectedMinChargeHours || 0,
      selectedMinChargeAmount: booking.selectedMinChargeAmount || '0',
      maxCap,
      maxBikeAmount: vendor?.maxBikeAmount || '0',
      maxCarAmount: vendor?.maxCarAmount || '0',
      maxOthersAmount: vendor?.maxOthersAmount || '0',
      status: booking.status || '',
      isCustomer,
      gstPercentage: gstPct,
      handlingFee: handlingFeeAmt,
      platformFeePercentage: pfPct,
      vehicleCharges,
      isValet: booking.isValet || false,
      valetCharge: booking.valetCharge || "0",
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Fast summary bookings with server-side date filter via createdAt
exports.fastSummaryBookings = async (req, res) => {
  try {
    const { id } = req.params;
    const { startDate, endDate } = req.query;

    const filter = { vendorId: id, status: { $ne: 'CANCELLED' } };

    if (startDate || endDate) {
      const dateFilter = {};
      if (startDate) {
        const [d, m, y] = startDate.split('-');
        dateFilter.$gte = new Date(parseInt(y), parseInt(m) - 1, parseInt(d), 0, 0, 0, 0);
      }
      if (endDate) {
        const [d, m, y] = endDate.split('-');
        dateFilter.$lte = new Date(parseInt(y), parseInt(m) - 1, parseInt(d), 23, 59, 59, 999);
      }
      filter.$or = [
        { createdAt: dateFilter },
        { updatedAt: dateFilter }
      ];
    }

    const [bookings, vendor] = await Promise.all([
      Booking.find(filter, {
        vendorId: 1, userid: 1, vendorName: 1, bookType: 1, sts: 1,
        bookingDate: 1, bookingTime: 1, parkingDate: 1, parkingTime: 1,
        exitvehicledate: 1, exitvehicletime: 1, parkedDate: 1, parkedTime: 1,
        amount: 1, totalamout: 1, payableamout: 1, status: 1,
        vehicleType: 1, vehicleNumber: 1, paymentMode: 1,
        personName: 1, mobileNumber: 1, invoiceid: 1, otp: 1,
        subsctiptiontype: 1, subsctiptionenddate: 1, invoice: 1,
        approvedDate: 1, approvedTime: 1, isValet: 1, valetCharge: 1,
      }).lean(),
      vendorModel.findById(id, { maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1 }).lean()
    ]);

    const sanitizedBookings = (bookings || []).map(b => {
      if (!isPassOrSubscriptionBooking(b) && vendor) {
        const rawAmt = parseFloat(b.amount) || 0;
        const capped = applyMaxCap(rawAmt, b.vehicleType, vendor);
        if (rawAmt > capped && capped > 0) {
          const rawTotal = parseFloat(b.totalamout) || 0;
          return {
            ...b,
            amount: capped.toFixed(2),
            totalamout: rawTotal > 0 ? (rawTotal - (rawAmt - capped)).toFixed(2) : capped.toFixed(2)
          };
        }
      }
      return b;
    });

    res.status(200).json({
      bookings: sanitizedBookings,
      maxBikeAmount: vendor?.maxBikeAmount || '0',
      maxCarAmount: vendor?.maxCarAmount || '0',
      maxOthersAmount: vendor?.maxOthersAmount || '0'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Fast transactions with server-side date filter — returns user and non-user in one call
exports.fastTransactions = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { startDate, endDate } = req.query;

    if (!vendorId) {
      return res.status(400).json({ success: false, message: 'Vendor ID is required' });
    }

    const matchFilter = { vendorId };

    if (startDate || endDate) {
      const createdAtFilter = {};
      if (startDate) {
        const [d, m, y] = startDate.split('-');
        createdAtFilter.$gte = new Date(parseInt(y), parseInt(m) - 1, parseInt(d), 0, 0, 0, 0);
      }
      if (endDate) {
        const [d, m, y] = endDate.split('-');
        createdAtFilter.$lte = new Date(parseInt(y), parseInt(m) - 1, parseInt(d), 23, 59, 59, 999);
      }
      matchFilter.createdAt = createdAtFilter;
    }

    const basePipeline = (extra) => [
      { $match: { ...matchFilter, ...extra } },
      {
        $addFields: {
          totalNum: { $toDouble: { $ifNull: ['$totalAmount', '0'] } },
          receivableNum: { $toDouble: { $ifNull: ['$receivableAmount', '0'] } },
          hasExit: {
            $cond: [{ $and: [{ $ne: ['$exitDate', null] }, { $ne: ['$exitTime', null] }] }, 1, 0]
          }
        }
      },
      {
        $addFields: {
          priority: {
            $cond: [
              { $and: [{ $gt: ['$totalNum', 0] }, { $gt: ['$receivableNum', 0] }, { $eq: ['$hasExit', 1] }] },
              1,
              { $cond: [{ $gt: ['$totalNum', 0] }, 2, 3] }
            ]
          }
        }
      },
      { $sort: { bookingId: 1, priority: 1, totalNum: -1, _id: -1 } },
      { $group: { _id: '$bookingId', bestRecord: { $first: '$$ROOT' } } },
      { $replaceRoot: { newRoot: '$bestRecord' } },
      { $lookup: { from: 'bookings', localField: 'bookingId', foreignField: '_id', as: 'bookingDetails' } },
      {
        $project: {
          _id: 1, personName: 1, bookingId: 1, invoiceId: 1, userId: 1,
          bookingDate: 1, parkingDate: 1, parkingTime: 1, vehicleNumber: 1,
          exitDate: 1, exitTime: 1, status: 1,
          bookingStatus: { $arrayElemAt: ['$bookingDetails.status', 0] },
          subscriptionType: 1, vendorName: 1, vendorId: 1, bookingType: 1, vehicleType: 1,
          bookingAmount: 1, handlingFee: 1, platformFee: 1, receivableAmount: 1, gstAmount: 1, totalAmount: 1,
          parkedDate: { $arrayElemAt: ['$bookingDetails.parkedDate', 0] },
          parkedTime: { $arrayElemAt: ['$bookingDetails.parkedTime', 0] },
          exitvehicledate: { $arrayElemAt: ['$bookingDetails.exitvehicledate', 0] },
          exitvehicletime: { $arrayElemAt: ['$bookingDetails.exitvehicletime', 0] },
          subsctiptionenddate: { $arrayElemAt: ['$bookingDetails.subsctiptionenddate', 0] },
          invoice: { $arrayElemAt: ['$bookingDetails.invoice', 0] },
          otp: { $arrayElemAt: ['$bookingDetails.otp', 0] },
        }
      }
    ];

    const mapTx = (t, isUser) => {
      const platformFee = parseFloat(t.platformFee || '0');
      const receivable = parseFloat(t.receivableAmount || '0');
      return {
        invoice: t.invoice || null,
        username: t.personName || null,
        _id: t._id,
        bookingId: t.bookingId || null,
        invoiceid: t.invoiceId || null,
        userid: t.userId || null,
        bookingDate: t.parkingDate || t.bookingDate || null,
        bookingTime: t.parkingTime || null,
        exitdate: t.exitDate || null,
        exittime: t.exitTime || null,
        status: t.bookingStatus || t.status || null,
        sts: t.subscriptionType || null,
        otp: t.otp || null,
        vendorname: t.vendorName || null,
        vendorid: t.vendorId || null,
        bookingtype: t.bookingType || null,
        vehicleType: t.vehicleType || null,
        vehiclenumber: t.vehicleNumber || null,
        amount: t.bookingAmount ? parseFloat(t.bookingAmount).toFixed(2) : '0.00',
        handlingfee: t.handlingFee ? parseFloat(t.handlingFee).toFixed(2) : '0.00',
        releasefee: platformFee.toFixed(2),
        recievableamount: receivable.toFixed(2),
        payableamout: receivable.toFixed(2),
        gstamout: t.gstAmount || '0.00',
        totalamout: t.totalAmount || '0.00',
        parkedDate: t.parkedDate || null,
        parkedTime: t.parkedTime || null,
        exitvehicledate: t.exitvehicledate || null,
        exitvehicletime: t.exitvehicletime || null,
        subsctiptionenddate: t.subsctiptionenddate || null,
        isUserBooking: isUser,
      };
    };

    const [userTx, vendorTx] = await Promise.all([
      BookingTransaction.aggregate(basePipeline({ userId: { $ne: null, $exists: true } })),
      BookingTransaction.aggregate(basePipeline({ $or: [{ userId: null }, { userId: { $exists: false } }] })),
    ]);

    res.status(200).json({
      success: true,
      userData: userTx.map(t => mapTx(t, true)),
      nonUserData: vendorTx.map(t => mapTx(t, false)),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.fastSubscriptionBookings = async (req, res) => {
  try {
    const { vendorId } = req.params;

    const fields = {
      vendorId: 1, userid: 1, vendorName: 1, bookType: 1, sts: 1,
      bookingDate: 1, bookingTime: 1, parkingDate: 1, parkingTime: 1,
      exitvehicledate: 1, exitvehicletime: 1, parkedDate: 1, parkedTime: 1,
      amount: 1, totalamout: 1, payableamout: 1, status: 1,
      vehicleType: 1, vehicleNumber: 1, cancelledStatus: 1, carType: 1,
      personName: 1, mobileNumber: 1, invoiceid: 1, otp: 1,
      subsctiptiontype: 1, subsctiptionenddate: 1, invoice: 1,
      approvedDate: 1, approvedTime: 1, paymentMode: 1,
    };

    const bookings = await Booking.find(
      {
        vendorId,
        sts: { $regex: /subscription|weekly|15day|monthly|7day|7 days/i },
      },
      fields
    ).sort({ createdAt: -1 }).lean();

    res.status(200).json({ success: true, bookings: bookings || [] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.fastExitData = async (req, res) => {
  try {
    const { bookingId } = req.params;

    const [booking, gstFeeData] = await Promise.all([
      Booking.findById(bookingId, {
        vendorId: 1, userid: 1, vehicleType: 1, sts: 1, bookType: 1,
        parkedDate: 1, parkedTime: 1, parkingDate: 1, parkingTime: 1,
        amount: 1, discountAmount: 1, selectedMinChargeType: 1, selectedMinChargeHours: 1, selectedMinChargeAmount: 1, allCharges: 1, invoiceid: 1, status: 1,
        isValet: 1, valetCharge: 1,
      }).lean(),
      Gstfee.findOne({}, { gst: 1, handlingfee: 1 }).lean(),
    ]);

    if (!booking) {
      return res.status(404).json({ success: false, error: 'Booking not found' });
    }

    const vendor = await vendorModel.findById(booking.vendorId, {
      platformfee: 1, customerplatformfee: 1, vendorName: 1, upiId: 1,
      maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1,
    }).lean();

    const vehicleType = booking.vehicleType || '';
    const vehicleCharges = (booking.allCharges || []).filter(c => c.category === vehicleType);

    const isCustomer = !!(booking.userid && booking.userid.trim());
    const gstPct = parseFloat(gstFeeData?.gst || '0') || 0;
    const handlingFeeAmt = parseFloat(gstFeeData?.handlingfee || '0') || 0;
    const pfPct = Math.ceil(
      parseFloat(isCustomer ? (vendor?.customerplatformfee || '0') : (vendor?.platformfee || '0')) || 0
    );

    const vType = (vehicleType || '').toLowerCase();
    let maxCap = 0;
    if (!isPassOrSubscriptionBooking(booking)) {
      if (vType.includes('bike')) maxCap = parseFloat(vendor?.maxBikeAmount) || 0;
      else if (vType.includes('car')) maxCap = parseFloat(vendor?.maxCarAmount) || 0;
      else maxCap = parseFloat(vendor?.maxOthersAmount) || 0;
    }

    res.status(200).json({
      success: true,
      parkedDate: booking.parkedDate || booking.parkingDate || '',
      parkedTime: booking.parkedTime || booking.parkingTime || '',
      invoiceid: booking.invoiceid || '',
      sts: booking.sts || '',
      bookType: booking.bookType || '',
      vehicleType,
      amount: booking.amount || '0',
      discountAmount: booking.discountAmount || '0',
      selectedMinChargeType: booking.selectedMinChargeType || '',
      selectedMinChargeHours: booking.selectedMinChargeHours || 0,
      selectedMinChargeAmount: booking.selectedMinChargeAmount || '0',
      maxCap,
      maxBikeAmount: vendor?.maxBikeAmount || '0',
      maxCarAmount: vendor?.maxCarAmount || '0',
      maxOthersAmount: vendor?.maxOthersAmount || '0',
      status: booking.status || '',
      isCustomer,
      gstPercentage: gstPct,
      handlingFee: handlingFeeAmt,
      platformFeePercentage: pfPct,
      vehicleCharges,
      vendorName: vendor?.vendorName || '',
      upiId: vendor?.upiId || '',
      isValet: booking.isValet || false,
      valetCharge: booking.valetCharge || "0",
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.fastManageBookings = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { startDate, endDate } = req.query;

    const filter = { vendorId };

    if (startDate || endDate) {
      const createdAtFilter = {};
      if (startDate) {
        const [d, m, y] = startDate.split('-');
        createdAtFilter.$gte = new Date(parseInt(y), parseInt(m) - 1, parseInt(d), 0, 0, 0, 0);
      }
      if (endDate) {
        const [d, m, y] = endDate.split('-');
        createdAtFilter.$lte = new Date(parseInt(y), parseInt(m) - 1, parseInt(d), 23, 59, 59, 999);
      }
      filter.createdAt = createdAtFilter;
    }

    const fields = {
      vendorId: 1, userid: 1, vendorName: 1, bookType: 1, sts: 1,
      bookingDate: 1, bookingTime: 1, parkingDate: 1, parkingTime: 1,
      exitvehicledate: 1, exitvehicletime: 1, parkedDate: 1, parkedTime: 1,
      amount: 1, totalamout: 1, payableamout: 1, status: 1,
      vehicleType: 1, vehicleNumber: 1, cancelledStatus: 1,
      personName: 1, mobileNumber: 1, invoiceid: 1, otp: 1,
      subsctiptiontype: 1, subsctiptionenddate: 1, invoice: 1,
      approvedDate: 1, approvedTime: 1, paymentMode: 1,
      vehicleImages: 1,
    };

    const bookings = await Booking.find(filter, fields).sort({ createdAt: -1 }).lean();

    const cars = [];
    const bikes = [];
    const others = [];

    for (const b of bookings) {
      const vt = (b.vehicleType || '').toLowerCase();
      if (vt === 'car') cars.push(b);
      else if (vt === 'bike') bikes.push(b);
      else others.push(b);
    }

    res.status(200).json({ success: true, cars, bikes, others });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.fastRequestBookings = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const fields = {
      vendorId: 1, userid: 1, vendorName: 1, bookType: 1, sts: 1,
      bookingDate: 1, bookingTime: 1, parkingDate: 1, parkingTime: 1,
      exitvehicledate: 1, exitvehicletime: 1, parkedDate: 1, parkedTime: 1,
      amount: 1, totalamout: 1, payableamout: 1, status: 1,
      vehicleType: 1, vehicleNumber: 1, cancelledStatus: 1,
      personName: 1, mobileNumber: 1, invoiceid: 1, otp: 1,
      subsctiptiontype: 1, subsctiptionenddate: 1, invoice: 1,
      approvedDate: 1, approvedTime: 1, paymentMode: 1,
      vehicleImages: 1,
    };
    const bookings = await Booking.find(
      { vendorId, status: { $in: ['PENDING', 'Approved', 'Cancelled'] } },
      fields
    ).sort({ createdAt: -1 }).lean();
    const pending = [], approved = [], cancelled = [];
    for (const b of bookings) {
      const s = (b.status || '').toLowerCase();
      if (s === 'pending') pending.push(b);
      else if (s === 'approved') approved.push(b);
      else cancelled.push(b);
    }
    res.status(200).json({ success: true, pending, approved, cancelled });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.fetchbookingforsummary = async (req, res) => {
  try {
    const { id } = req.params;

    // Fetch bookings for the vendor that are NOT cancelled.
    // NOTE: Summary report wants Instant bookings only after exit,
    // so we transform the response (without updating DB).
    const [bookings, vendor] = await Promise.all([
      Booking.find({
        vendorId: id,
        status: { $ne: "CANCELLED" },
      }).lean(),
      vendorModel.findById(id, { maxBikeAmount: 1, maxCarAmount: 1, maxOthersAmount: 1 }).lean()
    ]);

    if (!bookings || bookings.length === 0) {
      return res.status(200).json({ bookings: [] });
    }

    const normalize = (v) => (v ?? "").toString().trim().toLowerCase();

    const convertTo24Hour = (time) => {
      const t = (time ?? "").toString().trim();
      if (!t) return "00:00";

      // Already 24h like "13:05"
      if (/^\d{1,2}:\d{2}$/.test(t)) return t.padStart(5, "0");

      // "hh:mm AM/PM"
      const parts = t.split(/\s+/);
      if (parts.length < 2) return "00:00";
      const timePart = parts[0];
      const modifier = parts[1].toUpperCase();
      let [hours, minutes] = timePart.split(":");
      if (!hours || !minutes) return "00:00";

      let h = parseInt(hours, 10);
      const m = parseInt(minutes, 10);
      if (Number.isNaN(h) || Number.isNaN(m)) return "00:00";

      if (modifier === "PM" && h !== 12) h += 12;
      if (modifier === "AM" && h === 12) h = 0;

      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    };

    const toComparableDate = (dateStr, timeStr) => {
      const d = (dateStr ?? "").toString().trim();
      if (!d) return new Date(0);
      const parts = d.split("-");
      if (parts.length !== 3) return new Date(0);

      // Ensure day and month are two digits for ISO compatibility
      const dd = parts[0].padStart(2, '0');
      const mm = parts[1].padStart(2, '0');
      const yyyy = parts[2];

      const time24 = convertTo24Hour(timeStr);
      const iso = `${yyyy}-${mm}-${dd}T${time24}:00`;
      const dt = new Date(iso);
      return Number.isNaN(dt.getTime()) ? new Date(0) : dt;
    };

    // Instant summary rule:
    // - Instant booking should appear only after exit
    // - Use exit date/time as effective booking date/time for filtering/sorting in frontend
    const transformed = bookings
      .map((b) => {
        const sts = normalize(b.sts);
        const bookType = normalize(b.bookType);
        const isInstant = sts === "instant" || bookType === "instant";

        if (!isInstant) return b;

        const exitDate = (b.exitvehicledate ?? "").toString().trim();
        if (!exitDate) return null; // exclude instant bookings without exit

        const exitTime = (b.exitvehicletime ?? "").toString().trim();
        let finalAmt = b.amount;
        let finalTotal = b.totalamout;
        if (vendor) {
          const rawAmt = parseFloat(b.amount) || 0;
          const capped = applyMaxCap(rawAmt, b.vehicleType, vendor);
          if (rawAmt > capped && capped > 0) {
            finalAmt = capped.toFixed(2);
            const rawTotal = parseFloat(b.totalamout) || 0;
            finalTotal = rawTotal > 0 ? (rawTotal - (rawAmt - capped)).toFixed(2) : capped.toFixed(2);
          }
        }
        return {
          ...b,
          amount: finalAmt,
          totalamout: finalTotal,
          bookingDate: exitDate,
          bookingTime: exitTime || b.bookingTime || "",
        };
      })
      .filter(Boolean);

    transformed.sort((a, b) => {
      const da = toComparableDate(a.bookingDate, a.bookingTime);
      const db = toComparableDate(b.bookingDate, b.bookingTime);
      return db - da; // latest first
    });

    res.status(200).json({ bookings: transformed });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
exports.getBookingsparked = async (req, res) => {
  try {
    const { id } = req.params;

    const bookings = await Booking.find({
      vendorId: id,
      status: { $in: ['PARKED', 'Parked'] }
    });

    if (!bookings || bookings.length === 0) {
      return res.status(400).json({ message: "No parked bookings found for this vendor" });
    }
    res.status(200).json({ bookings });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
exports.getSearchableBookings = async (req, res) => {
  try {
    const { id } = req.params;
    const vendorId = id.trim();

    const bookings = await Booking.find({
      vendorId: vendorId,
      status: { $regex: /PARKED/i },
      $or: [
        { exitvehicledate: { $exists: false } },
        { exitvehicledate: null },
        { exitvehicledate: "" },
        { exitvehicledate: "null" }
      ]
    }).sort({ createdAt: -1 });

    res.status(200).json({ bookings: bookings || [] });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
exports.getSearchScreenBookings = async (req, res) => {
  try {
    const { id } = req.params;
    const vendorId = id.trim();

    // Build today's date string in DD-MM-YYYY (matches the app's stored format)
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const todayStr = `${day}-${month}-${year}`;

    const bookings = await Booking.find({
      vendorId: vendorId,
      $or: [
        // On-Parking tab: active statuses (must not have an exit date)
        {
          status: { $in: ['PARKED', 'parked', 'BOOKED', 'Approved', 'PENDING'] },
          $or: [
            { exitvehicledate: { $exists: false } },
            { exitvehicledate: null },
            { exitvehicledate: '' },
            { exitvehicledate: 'null' },
          ],
        },
        // On-Parking tab: COMPLETED subscription passes that haven't been exited yet
        {
          status: { $in: ['COMPLETED', 'completed'] },
          $or: [
            { exitvehicledate: { $exists: false } },
            { exitvehicledate: null },
            { exitvehicledate: '' },
            { exitvehicledate: 'null' },
          ],
        },
        // Completed tab: today's exited bookings
        { status: { $in: ['COMPLETED', 'completed'] }, exitvehicledate: todayStr },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ bookings: bookings || [] });
  } catch (error) {
    console.error('Error fetching search screen bookings:', error);
    res.status(500).json({ message: error.message });
  }
};

exports.getBookingsByuserid = async (req, res) => {
  try {
    const { id } = req.params;

    // Fetch user's mobile number
    const user = await User.findOne({ uuid: id }, "userMobile");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    const userMobile = user.userMobile;

    // Fetch user's vehicles
    const vehicles = await Vehicle.find({ userId: id }, "vehicleNo");
    const vehicleNumbers = vehicles.map(v => v.vehicleNo);

    // Fetch bookings by userid OR mobileNumber OR vehicleNumber
    const bookings = await Booking.find({
      $or: [
        { userid: id },
        { mobileNumber: userMobile },
        { vehicleNumber: { $in: vehicleNumbers } }
      ]
    });

    if (!bookings || bookings.length === 0) {
      return res.status(200).json({ message: "No bookings found for this user" });
    }

    const convertTo24Hour = (time) => {
      if (!time) return '00:00'; // Default if time is missing
      const [timePart, modifier] = time.split(' ');
      let [hours, minutes] = timePart.split(':');
      if (modifier === 'PM' && hours !== '12') {
        hours = parseInt(hours, 10) + 12;
      }
      if (modifier === 'AM' && hours === '12') {
        hours = '00';
      }
      return `${hours}:${minutes}`;
    };

    // Sort by bookingDate + bookingTime (latest first)
    bookings.sort((a, b) => {
      const dateA = new Date(`${a.bookingDate.split('-').reverse().join('-')}T${convertTo24Hour(a.bookingTime)}`);
      const dateB = new Date(`${b.bookingDate.split('-').reverse().join('-')}T${convertTo24Hour(b.bookingTime)}`);
      return dateB - dateA;
    });

    res.status(200).json({ bookings });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};


exports.fetchmonthlysubuser = async (req, res) => {
  try {
    const { id } = req.params;

    // Fetch user's mobile number
    const user = await User.findOne({ uuid: id }, "userMobile");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    const userMobile = user.userMobile;

    // Fetch user's vehicles
    const vehicles = await Vehicle.find({ userId: id }, "vehicleNo");
    const vehicleNumbers = vehicles.map(v => v.vehicleNo);

    // Fetch bookings that are Subscription type only
    const bookings = await Booking.find({
      sts: "Subscription",
      $or: [
        { userid: id },
        { mobileNumber: userMobile },
        { vehicleNumber: { $in: vehicleNumbers } }
      ]
    });

    if (!bookings || bookings.length === 0) {
      return res.status(200).json({ message: "No subscription bookings found for this user" });
    }

    // Enhanced matching display
    console.log(`\n📋 === MONTHLY SUBSCRIPTION BOOKING MATCHING SUMMARY ===`);
    console.log(`User ID: ${id}`);
    console.log(`User Mobile: ${userMobile}`);
    console.log(`User Vehicles: ${vehicleNumbers.join(', ') || 'None'}`);
    console.log(`\n📋 === MATCHED SUBSCRIPTION BOOKINGS ===`);
    console.log(`🚗 VEHICLE NUMBER | 📱 MOBILE NUMBER      | MATCH TYPE`);
    console.log(`-----------------|----------------------|------------`);

    bookings.forEach((booking) => {
      const vehicleNum = (booking.vehicleNumber || 'No vehicle').padEnd(15);
      const mobile = (booking.mobileNumber || 'NO MOBILE').padEnd(20);

      // Determine match type
      let matchType = '';
      if (booking.userid === id) {
        matchType = 'USER ID';
      } else if (booking.mobileNumber === userMobile) {
        matchType = 'MOBILE';
      } else if (vehicleNumbers.includes(booking.vehicleNumber)) {
        matchType = 'VEHICLE';
      } else {
        matchType = 'UNKNOWN';
      }

      console.log(`${vehicleNum} | ${mobile} | ${matchType}`);
    });

    // Show breakdown
    const matchedByUserId = bookings.filter(b => b.userid === id).length;
    const matchedByMobile = bookings.filter(b => b.mobileNumber === userMobile && b.userid !== id).length;
    const matchedByVehicle = bookings.filter(b => vehicleNumbers.includes(b.vehicleNumber) && b.userid !== id && b.mobileNumber !== userMobile).length;

    console.log(`\n📊 Breakdown:`);
    console.log(`   - Matched by User ID: ${matchedByUserId}`);
    console.log(`   - Matched by Mobile: ${matchedByMobile}`);
    console.log(`   - Matched by Vehicle: ${matchedByVehicle}`);
    console.log(`   - Total: ${bookings.length}`);
    console.log(`📋 === END MONTHLY SUBSCRIPTION MATCHING SUMMARY ===\n`);

    const convertTo24Hour = (time) => {
      if (!time) return '00:00';
      const [timePart, modifier] = time.split(' ');
      let [hours, minutes] = timePart.split(':');
      if (modifier === 'PM' && hours !== '12') hours = parseInt(hours, 10) + 12;
      if (modifier === 'AM' && hours === '12') hours = '00';
      return `${hours}:${minutes}`;
    };

    // Sort by bookingDate + bookingTime (latest first)
    bookings.sort((a, b) => {
      const dateA = new Date(`${a.bookingDate.split('-').reverse().join('-')}T${convertTo24Hour(a.bookingTime)}`);
      const dateB = new Date(`${b.bookingDate.split('-').reverse().join('-')}T${convertTo24Hour(b.bookingTime)}`);
      return dateB - dateA;
    });

    // Add spaceid from vendor collection to each booking
    const bookingsWithSpaceid = await Promise.all(
      bookings.map(async (booking) => {
        const bookingObj = booking.toObject ? booking.toObject() : booking;

        // Fetch vendor by vendorId to get spaceid
        if (booking.vendorId) {
          const vendor = await vendorModel.findOne({ vendorId: booking.vendorId });
          if (vendor && vendor.spaceid) {
            bookingObj.spaceid = vendor.spaceid;
          }
        }

        return bookingObj;
      })
    );

    res.status(200).json({ bookings: bookingsWithSpaceid });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.withoutsubgetBookingsByuserid = async (req, res) => {
  try {
    const { id } = req.params;

    // Fetch the user to get their mobile number
    const user = await User.findOne({ uuid: id }, "userMobile");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    const userMobile = user.userMobile;

    // Fetch user's vehicles to get vehicle numbers
    const vehicles = await Vehicle.find({ userId: id }, "vehicleNo");
    const vehicleNumbers = vehicles.map(v => v.vehicleNo);

    // Find bookings where:
    // 1. userid matches OR
    // 2. mobileNumber matches OR
    // 3. vehicleNumber matches user's vehicles
    // Excluding Subscription bookings
    const bookings = await Booking.find({
      $and: [
        { sts: { $ne: "Subscription" } },
        {
          $or: [
            { userid: id },
            { mobileNumber: userMobile },
            { vehicleNumber: { $in: vehicleNumbers } }
          ]
        }
      ]
    });

    if (!bookings || bookings.length === 0) {
      return res.status(200).json({ message: "No bookings found for this user" });
    }

    // Log bookings matched by mobile number only
    const mobileMatchedBookings = bookings.filter(
      booking => booking.mobileNumber === userMobile && booking.userid !== id
    );
    console.log("Bookings matched by mobile number only:", mobileMatchedBookings);

    // Robust timestamp generator (handles various date/time formats)
    const getSortTimestamp = (booking) => {
      const dateStr = booking.bookingDate || "";
      const timeStr = booking.bookingTime || "";
      const patterns = [
        "DD-MM-YYYY hh:mm A",
        "DD/MM/YYYY hh:mm A",
        "DD-MM-YYYY HH:mm",
        "DD/MM/YYYY HH:mm",
        "YYYY-MM-DD HH:mm",
        "YYYY/MM/DD HH:mm",
        "DD-MM-YYYY",
        "DD/MM/YYYY",
        "YYYY-MM-DD",
        "YYYY/MM/DD"
      ];
      const combined = `${dateStr} ${timeStr}`.trim();
      let m = moment(combined, patterns, true);
      if (!m.isValid()) {
        m = moment(dateStr, patterns, true);
      }
      if (!m.isValid()) {
        if (booking.createdAt) {
          const created = moment(booking.createdAt);
          if (created.isValid()) return created.valueOf();
        }
        return 0;
      }
      return m.valueOf();
    };

    // Sort bookings by parsed timestamp (descending): latest first
    bookings.sort((a, b) => getSortTimestamp(b) - getSortTimestamp(a));

    // Return all matched bookings
    res.status(200).json({ bookings });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getBookingById = async (req, res) => {
  try {
    const bookingId = req.params.id;
    console.log("This is bookingId", bookingId)

    // Validate ObjectId format
    if (!bookingId.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({ error: "Invalid booking ID format" });
    }

    // Try to find by BookingTransaction._id first
    let transaction = await BookingTransaction.findById(bookingId);
    console.log("transaction", transaction);

    // If not found by _id, try finding by bookingId (Booking._id)
    if (!transaction) {
      transaction = await BookingTransaction.findOne({ bookingId: bookingId });
    }

    if (!transaction) {
      return res.status(404).json({ error: "Transaction not found" });
    }

    // Map BookingTransaction fields to match expected response format
    const bookingData = {
      _id: transaction._id,
      bookingId: transaction.bookingId,
      userid: transaction.userId || null,
      vendorId: transaction.vendorId || null,
      vendorName: transaction.vendorName || null,
      vehicleNumber: transaction.vehicleNumber || null,
      vehicleType: transaction.vehicleType || null,
      personName: transaction.personName || null,
      mobileNumber: transaction.mobileNumber || null,
      // Transaction details - map to Flutter expected format
      amount: transaction.bookingAmount || "0.00",
      gstamout: transaction.gstAmount || "0.00",
      handlingfee: transaction.handlingFee || "0.00",
      totalamout: transaction.totalAmount || "0.00",
      releasefee: transaction.platformFee || "0.00",
      recievableamount: transaction.receivableAmount || "0.00",
      payableamout: transaction.payableAmount || "0.00",
      // Booking details
      bookingDate: transaction.bookingDate || null,
      parkingDate: transaction.parkingDate || null,
      exitvehicledate: transaction.exitDate || null,
      bookingTime: transaction.bookingTime || null,
      parkingTime: transaction.parkingTime || null,
      exitvehicletime: transaction.exitTime || null,
      // Booking type
      bookType: transaction.bookingType || null,
      subsctiptiontype: transaction.subscriptionType || null,
      subsctiptionenddate: transaction.subscriptionEndDate || null,
      sts: transaction.sts || null,
      // Status
      status: transaction.status || null,
      settlemtstatus: transaction.settlemtstatus || "pending",
      invoiceid: transaction.invoiceId || null,
      // Charges
      charges: transaction.charges || null,
      vendorCharges: transaction.vendorCharges || null,
      allCharges: transaction.allCharges || [],
      // Dates
      transactionDate: transaction.transactionDate || null,
      transactionDateString: transaction.transactionDateString || null,
      completedAt: transaction.completedAt || null,
      createdAt: transaction.createdAt || null,
      updatedAt: transaction.updatedAt || null
    };

    res.status(200).json({
      message: "Booking details fetched successfully",
      data: bookingData
    });
  } catch (error) {
    console.error("Error fetching booking:", error);
    res.status(500).json({ error: "An error occurred while fetching the booking" });
  }
};

exports.getAllBookings = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      vendorId,
      vehicleType,
      sts,
      status,
      bookingDate,
      bookingFromDate,
      bookingToDate,
      fromDate,
      toDate,
      bookingFromTime,
      bookingToTime,
      fromTime,
      toTime,
      bookingSource,
      search
    } = req.query;

    const finalQuery = { $and: [] };
    const baseConditions = {};

    if (vendorId) baseConditions.vendorId = vendorId;
    if (vehicleType) baseConditions.vehicleType = vehicleType;
    if (sts) baseConditions.sts = sts;
    if (status) baseConditions.status = { $regex: new RegExp(`^${status}$`, 'i') };

    const parseTimeToMinutes = (timeStr) => {
      if (!timeStr || typeof timeStr !== 'string') return null;
      const trimmed = timeStr.trim();
      const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
      if (!match) return null;
      let hours = parseInt(match[1], 10);
      const minutes = parseInt(match[2], 10);
      const modifier = match[3]?.toUpperCase();
      if (modifier === 'PM' && hours !== 12) hours += 12;
      if (modifier === 'AM' && hours === 12) hours = 0;
      return hours * 60 + minutes;
    };

    const getDateFormats = (dateObj) => {
      const d = String(dateObj.getDate()).padStart(2, '0');
      const m = String(dateObj.getMonth() + 1).padStart(2, '0');
      const y = dateObj.getFullYear();
      return [`${d}-${m}-${y}`, `${d}/${m}/${y}`, `${y}-${m}-${d}`];
    };

    const buildBookingTimeExpr = () => ({
      $let: {
        vars: {
          cleanTime: { $trim: { input: { $ifNull: ['$bookingTime', { $ifNull: ['$parkingTime', ''] }] } } }
        },
        in: {
          $let: {
            vars: {
              parts: { $split: ['$$cleanTime', ' '] }
            },
            in: {
              $let: {
                vars: {
                  timeParts: { $split: [{ $arrayElemAt: ['$$parts', 0] }, ':'] },
                  ampm: { $toUpper: { $ifNull: [{ $arrayElemAt: ['$$parts', 1] }, ''] } }
                },
                in: {
                  $let: {
                    vars: {
                      rawHour: { $convert: { input: { $arrayElemAt: ['$$timeParts', 0] }, to: 'int', onError: 0, onNull: 0 } },
                      rawMin: { $convert: { input: { $arrayElemAt: ['$$timeParts', 1] }, to: 'int', onError: 0, onNull: 0 } }
                    },
                    in: {
                      $add: [
                        {
                          $multiply: [
                            {
                              $switch: {
                                branches: [
                                  {
                                    case: { $and: [{ $eq: ['$$ampm', 'PM'] }, { $ne: ['$$rawHour', 12] }] },
                                    then: { $add: ['$$rawHour', 12] }
                                  },
                                  {
                                    case: { $and: [{ $eq: ['$$ampm', 'AM'] }, { $eq: ['$$rawHour', 12] }] },
                                    then: 0
                                  }
                                ],
                                default: '$$rawHour'
                              }
                            },
                            60
                          ]
                        },
                        '$$rawMin'
                      ]
                    }
                  }
                }
              }
            }
          }
        }
      }
    });

    const startStr = bookingFromDate || fromDate;
    const endStr = bookingToDate || toDate;
    const startTime = bookingFromTime || fromTime;
    const endTime = bookingToTime || toTime;

    const parseDateInput = (str) => {
      if (!str || typeof str !== 'string') return null;
      if (str.includes('-')) {
        const parts = str.split('-');
        if (parts[0].length === 4) {
          return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        } else if (parts[2].length === 4) {
          return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
        }
      } else if (str.includes('/')) {
        const parts = str.split('/');
        if (parts[2]?.length === 4) {
          return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
        }
      }
      const parsed = new Date(str);
      return isNaN(parsed.getTime()) ? null : parsed;
    };

    const fromD = parseDateInput(startStr || bookingDate);
    const toD = parseDateInput(endStr || bookingDate);
    const fromMin = parseTimeToMinutes(startTime);
    const toMin = parseTimeToMinutes(endTime);
    const timeExpr = buildBookingTimeExpr();

    if (fromD && toD) {
      const isSameDay = (
        fromD.getFullYear() === toD.getFullYear() &&
        fromD.getMonth() === toD.getMonth() &&
        fromD.getDate() === toD.getDate()
      );

      if (isSameDay) {
        const dayFormats = getDateFormats(fromD);
        finalQuery.$and.push({
          $or: [
            { bookingDate: { $in: dayFormats } },
            { parkingDate: { $in: dayFormats } }
          ]
        });
        if (fromMin !== null) {
          finalQuery.$and.push({ $expr: { $gte: [timeExpr, fromMin] } });
        }
        if (toMin !== null) {
          finalQuery.$and.push({ $expr: { $lte: [timeExpr, toMin] } });
        }
      } else {
        const startFormats = getDateFormats(fromD);
        const endFormats = getDateFormats(toD);

        const middleFormats = [];
        const curr = new Date(fromD);
        curr.setDate(curr.getDate() + 1);
        while (curr < toD && middleFormats.length < 1000) {
          middleFormats.push(...getDateFormats(curr));
          curr.setDate(curr.getDate() + 1);
        }

        if (fromMin !== null || toMin !== null) {
          const multiDayOr = [];

          const startDayConds = [
            { $or: [{ bookingDate: { $in: startFormats } }, { parkingDate: { $in: startFormats } }] }
          ];
          if (fromMin !== null) {
            startDayConds.push({ $expr: { $gte: [timeExpr, fromMin] } });
          }
          multiDayOr.push({ $and: startDayConds });

          if (middleFormats.length > 0) {
            multiDayOr.push({
              $or: [{ bookingDate: { $in: middleFormats } }, { parkingDate: { $in: middleFormats } }]
            });
          }

          const endDayConds = [
            { $or: [{ bookingDate: { $in: endFormats } }, { parkingDate: { $in: endFormats } }] }
          ];
          if (toMin !== null) {
            endDayConds.push({ $expr: { $lte: [timeExpr, toMin] } });
          }
          multiDayOr.push({ $and: endDayConds });

          finalQuery.$and.push({ $or: multiDayOr });
        } else {
          const allDates = [...startFormats, ...middleFormats, ...endFormats];
          finalQuery.$and.push({
            $or: [
              { bookingDate: { $in: allDates } },
              { parkingDate: { $in: allDates } },
              { createdAt: { $gte: new Date(new Date(fromD).setHours(0, 0, 0, 0)), $lte: new Date(new Date(toD).setHours(23, 59, 59, 999)) } }
            ]
          });
        }
      }
    } else if (fromD) {
      const startFormats = getDateFormats(fromD);
      const curr = new Date(fromD);
      curr.setDate(curr.getDate() + 1);
      const maxDate = new Date(fromD);
      maxDate.setMonth(maxDate.getMonth() + 3);
      const futureFormats = [];
      while (curr <= maxDate && futureFormats.length < 1000) {
        futureFormats.push(...getDateFormats(curr));
        curr.setDate(curr.getDate() + 1);
      }

      if (fromMin !== null) {
        finalQuery.$and.push({
          $or: [
            {
              $and: [
                { $or: [{ bookingDate: { $in: startFormats } }, { parkingDate: { $in: startFormats } }] },
                { $expr: { $gte: [timeExpr, fromMin] } }
              ]
            },
            { $or: [{ bookingDate: { $in: futureFormats } }, { parkingDate: { $in: futureFormats } }] }
          ]
        });
      } else {
        const allDates = [...startFormats, ...futureFormats];
        finalQuery.$and.push({
          $or: [
            { bookingDate: { $in: allDates } },
            { parkingDate: { $in: allDates } },
            { createdAt: { $gte: new Date(new Date(fromD).setHours(0, 0, 0, 0)) } }
          ]
        });
      }
    } else if (toD) {
      const endFormats = getDateFormats(toD);
      const curr = new Date(toD);
      curr.setDate(curr.getDate() - 1);
      const minDate = new Date(toD);
      minDate.setMonth(minDate.getMonth() - 3);
      const pastFormats = [];
      while (curr >= minDate && pastFormats.length < 1000) {
        pastFormats.push(...getDateFormats(curr));
        curr.setDate(curr.getDate() - 1);
      }

      if (toMin !== null) {
        finalQuery.$and.push({
          $or: [
            {
              $and: [
                { $or: [{ bookingDate: { $in: endFormats } }, { parkingDate: { $in: endFormats } }] },
                { $expr: { $lte: [timeExpr, toMin] } }
              ]
            },
            { $or: [{ bookingDate: { $in: pastFormats } }, { parkingDate: { $in: pastFormats } }] }
          ]
        });
      } else {
        const allDates = [...endFormats, ...pastFormats];
        finalQuery.$and.push({
          $or: [
            { bookingDate: { $in: allDates } },
            { parkingDate: { $in: allDates } },
            { createdAt: { $lte: new Date(new Date(toD).setHours(23, 59, 59, 999)) } }
          ]
        });
      }
    } else if (fromMin !== null || toMin !== null) {
      if (fromMin !== null) {
        finalQuery.$and.push({ $expr: { $gte: [timeExpr, fromMin] } });
      }
      if (toMin !== null) {
        finalQuery.$and.push({ $expr: { $lte: [timeExpr, toMin] } });
      }
    }

    if (Object.keys(baseConditions).length > 0) {
      finalQuery.$and.push(baseConditions);
    }

    if (bookingSource === 'user') {
      finalQuery.$and.push({ userId: { $exists: true, $ne: null, $ne: "" } });
    } else if (bookingSource === 'vendor') {
      finalQuery.$and.push({ $or: [{ userId: { $exists: false } }, { userId: null }, { userId: "" }] });
    }

    if (search) {
      finalQuery.$and.push({
        $or: [
          { personName: { $regex: search, $options: 'i' } },
          { vehicleNumber: { $regex: search, $options: 'i' } },
          { vendorName: { $regex: search, $options: 'i' } }
        ]
      });
    }


    const queryToExecute = finalQuery.$and.length > 0 ? finalQuery : {};

    const pageInt = parseInt(page);
    const limitInt = parseInt(limit);
    const skip = (pageInt - 1) * limitInt;

    const totalCount = await Booking.countDocuments(queryToExecute);

    const bookings = await Booking.find(queryToExecute)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitInt);

    res.status(200).json({
      bookings,
      totalCount,
      totalPages: Math.ceil(totalCount / limitInt)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getBookingFilterOptions = async (req, res) => {
  try {
    const vehicleTypes = await Booking.distinct('vehicleType');
    const stsTypes = await Booking.distinct('sts');
    const statusTypes = await Booking.distinct('status');

    res.status(200).json({
      vehicleTypes: vehicleTypes.filter(Boolean),
      stsTypes: stsTypes.filter(Boolean),
      statusTypes: statusTypes.filter(Boolean)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.deleteBooking = async (req, res) => {
  try {
    const id = req.params.id;

    if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({ error: "Invalid ID format" });
    }

    // 1. Try to delete the Booking document
    let booking = await Booking.findByIdAndDelete(id);

    if (booking) {
      // Delete any associated transactions
      await BookingTransaction.deleteMany({ bookingId: id });
    } else {
      // 2. If no booking was found, check if the ID belongs to a BookingTransaction
      const transaction = await BookingTransaction.findById(id);
      if (transaction) {
        const assocBookingId = transaction.bookingId;
        await BookingTransaction.findByIdAndDelete(id);
        booking = true; // Mark as success since we successfully deleted the transaction document
        if (assocBookingId) {
          await Booking.findByIdAndDelete(assocBookingId);
          // Clean up all transactions associated with that booking
          await BookingTransaction.deleteMany({ bookingId: assocBookingId });
        }
      } else {
        // 3. Fallback: If neither, check if there are transactions associated with this ID as a bookingId
        const txResult = await BookingTransaction.deleteMany({ bookingId: id });
        if (txResult.deletedCount > 0) {
          booking = true; // We successfully deleted associated transactions
        }
      }
    }

    if (!booking) {
      return res.status(404).json({ error: "Booking not found" });
    }

    res.status(200).json({ message: "Booking deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.deleteBookingsBulk = async (req, res) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: "Booking IDs are required" });
    }

    for (const id of ids) {
      // 1. Try to delete the Booking document
      let booking = await Booking.findByIdAndDelete(id);

      if (booking) {
        // Delete any associated transactions
        await BookingTransaction.deleteMany({ bookingId: id });
      } else {
        // 2. If no booking was found, check if the ID belongs to a BookingTransaction
        const transaction = await BookingTransaction.findById(id);
        if (transaction) {
          const assocBookingId = transaction.bookingId;
          await BookingTransaction.findByIdAndDelete(id);
          if (assocBookingId) {
            await Booking.findByIdAndDelete(assocBookingId);
            // Clean up all transactions associated with that booking
            await BookingTransaction.deleteMany({ bookingId: assocBookingId });
          }
        } else {
          // 3. Fallback: Check if there are transactions associated with this ID as a bookingId
          await BookingTransaction.deleteMany({ bookingId: id });
        }
      }
    }

    res.status(200).json({ message: "Bookings deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.updateBookingStatus = async (req, res) => {
  try {
    console.log("Parking Started to update status")

  } catch (err) {
    console.log("err in updare the status", err)
  }
}

exports.updateBooking = async (req, res) => {
  try {
    const { carType, personName, mobileNumber, vehicleNumber, isSubscription, bookingDate, bookingTime } = req.body;

    if (!carType || !personName || !mobileNumber || !vehicleNumber || !bookingDate) {
      return res.status(400).json({ error: "All fields are required" });
    }

    const updatedBooking = await Booking.findByIdAndUpdate(
      req.params.id,
      {
        carType,
        personName,
        mobileNumber,
        vehicleNumber,
        isSubscription,
        bookingDate,
        bookingTime
      },
      { new: true }
    );

    if (!updatedBooking) {
      return res.status(404).json({ error: "Booking not found" });
    }

    res.status(200).json({ message: "Booking updated successfully", booking: updatedBooking });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};


exports.updateBookingAmountAndHour = async (req, res) => {
  try {
    const { amount, hour, gstamout, totalamout, handlingfee, paymentMode, isFos, fosProvider } = req.body;
    const cleanFosProvider = String(fosProvider || "").trim();
    const fosActive = isFos === true || isFos === "true" || Boolean(cleanFosProvider);

    if ((!fosActive && amount === undefined) || hour === undefined) {
      return res.status(400).json({ error: "Amount and hour are required" });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: "Booking not found" });
    }

    // Fetch vendor details to get platform fee percentage
    const vendor = await vendorModel.findById(booking.vendorId);
    if (!vendor) {
      return res.status(404).json({ error: "Vendor not found" });
    }

    // Platform fee calculation: use platformfee if booking.userid exists, otherwise use customerplatformfee
    let platformFeePercentage = 0;
    if (booking.userid) {
      platformFeePercentage = parseFloat(vendor.customerplatformfee) || 0;
    } else {
      platformFeePercentage = parseFloat(vendor.platformfee) || 0;
    }
    // Always round UP the platform fee percentage (e.g., 1.05 → 2, 2.4 → 3, 2.6 → 3)
    platformFeePercentage = Math.ceil(platformFeePercentage);

    // Apply maximum amount cap strictly for Instant Parking (passes and subscriptions are not capped)
    const rawAmount = parseFloat(amount) || 0;
    const isPass = isPassOrSubscriptionBooking(booking);
    const cappedAmount = !isPass ? applyMaxCap(rawAmount, booking.vehicleType, vendor) : rawAmount;
    const roundedAmount = Math.ceil(cappedAmount);

    let roundedTotalAmount;
    let roundedGstAmount;

    if (rawAmount > cappedAmount && rawAmount > 0) {
      // Amount was capped! Recompute taxes/total based on capped amount
      if (gstamout !== undefined && parseFloat(gstamout) > 0) {
        const effectiveGstPct = parseFloat(gstamout) / rawAmount;
        roundedGstAmount = Math.ceil(cappedAmount * effectiveGstPct);
        const hFee = handlingfee !== undefined ? (parseFloat(handlingfee) || 0) : 0;
        roundedTotalAmount = Math.ceil(cappedAmount + roundedGstAmount + hFee);
      } else {
        roundedTotalAmount = roundedAmount;
      }
    } else {
      roundedGstAmount =
        gstamout !== undefined
          ? Math.ceil(parseFloat(gstamout) || 0)
          : undefined;
      roundedTotalAmount =
        totalamout !== undefined
          ? Math.ceil(parseFloat(totalamout) || 0)
          : roundedAmount;
    }

    // Calculate platform fee and receivable amount using rounded total amount
    const platformfee = (roundedTotalAmount * platformFeePercentage) / 100;
    const receivableAmount = roundedTotalAmount - platformfee;

    // Get India date & time without moment.js
    const nowInIndia = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    const [datePart, timePart] = nowInIndia.split(", "); // "DD/MM/YYYY", "HH:MM:SS AM/PM"

    // Convert DD/MM/YYYY to DD-MM-YYYY with padding
    const [d, m, y] = datePart.split("/");
    const day = d.padStart(2, '0');
    const month = m.padStart(2, '0');
    const year = y;
    const exitvehicledate = `${day}-${month}-${year}`;

    // Format time as "HH:MM AM/PM" (remove seconds if present)
    const timeParts = timePart.split(" ");
    const ampm = timeParts[timeParts.length - 1]; // Get AM/PM
    const timeOnly = timeParts.slice(0, -1).join(" ");
    const [h, min] = timeOnly.split(":");
    const hours = h.padStart(2, '0');
    const minutes = min.padStart(2, '0');
    const exitvehicletime = `${hours}:${minutes} ${ampm}`; // Format: "HH:MM AM/PM"

    // Update booking fields
    if (fosActive) {
      booking.amount = "0.00";
      booking.gstamout = "0.00";
      booking.totalamout = "0.00";
      booking.handlingfee = "0.00";
      booking.releasefee = "0.00";
      booking.recievableamount = "0.00";
      booking.payableamout = "0.00";
      booking.isFos = true;
      booking.fosProvider = cleanFosProvider;
      const fosFiles = Array.isArray(req.files) && req.files.length > 0
        ? req.files
        : (req.file ? [req.file] : []);
      if (fosFiles.length > 0) {
        const fosImageUrls = await Promise.all(
          fosFiles.map((file) => uploadImage(file.buffer, "bookings/fos-proofs"))
        );
        booking.fosProofImages = fosImageUrls;
        booking.fosProofImage = fosImageUrls[0] || "";
      }
    } else {
      booking.amount = roundedAmount.toFixed(2);
      booking.isFos = false;
      booking.fosProvider = "";
    }
    booking.hour = hour;
    booking.exitvehicledate = exitvehicledate;
    booking.exitvehicletime = exitvehicletime.toUpperCase(); // Standardize to uppercase AM/PM
    booking.status = "COMPLETED";

    // Standardize paymentMode persistence
    if (paymentMode) {
      booking.paymentMode = paymentMode;
    } else if (booking.userid && booking.userid.trim().isNotEmpty) {
      // Default to Online if it's a customer-side booking and no mode provided
      booking.paymentMode = booking.paymentMode || "Online";
    } else {
      booking.paymentMode = booking.paymentMode || "Cash";
    }

    if (!fosActive) {
      // Optional fields
      if (roundedGstAmount !== undefined)
        booking.gstamout = roundedGstAmount.toFixed(2);
      if (roundedTotalAmount !== undefined)
        booking.totalamout = roundedTotalAmount.toFixed(2);
      if (handlingfee !== undefined)
        booking.handlingfee = parseFloat(handlingfee).toFixed(2);

      // Add calculated fields (round to 2 decimals)
      booking.releasefee = platformfee.toFixed(2);
      booking.recievableamount = receivableAmount.toFixed(2);
      booking.payableamout = receivableAmount.toFixed(2);
    }

    const updatedBooking = await booking.save();

    // Log Activity
    const { logActivity } = require("../../../utils/activityLogger");
    await logActivity({
      req,
      actor: { vendorId: updatedBooking.vendorId },
      actorType: "VENDOR", // Usually vendor marks exit
      action: "EXITING",
      resourceType: "BOOKING",
      resourceId: updatedBooking._id,
      details: {
        amount: updatedBooking.amount,
        hour: updatedBooking.hour,
        vehicleNumber: updatedBooking.vehicleNumber,
        exitTime: updatedBooking.exitvehicletime
      }
    });

    // Create BookingTransaction record
    try {
      const bookingTransaction = new BookingTransaction({
        bookingId: updatedBooking._id,
        vendorId: updatedBooking.vendorId,
        vendorName: updatedBooking.vendorName,
        userId: updatedBooking.userid,
        vehicleNumber: updatedBooking.vehicleNumber,
        vehicleType: updatedBooking.vehicleType,
        personName: updatedBooking.personName,
        mobileNumber: updatedBooking.mobileNumber,
        // Transaction details
        bookingAmount: updatedBooking.amount,
        gstAmount: updatedBooking.gstamout,
        handlingFee: updatedBooking.handlingfee,
        totalAmount: updatedBooking.totalamout,
        platformFee: updatedBooking.releasefee,
        receivableAmount: updatedBooking.recievableamount,
        payableAmount: updatedBooking.payableamout,
        // Charges details
        charges: updatedBooking.charges,
        vendorCharges: updatedBooking.vendorCharges,
        allCharges: updatedBooking.allCharges || [],
        // Booking details
        bookingDate: updatedBooking.bookingDate,
        parkingDate: updatedBooking.parkingDate,
        exitDate: exitvehicledate,
        bookingTime: updatedBooking.bookingTime,
        parkingTime: updatedBooking.parkingTime,
        exitTime: exitvehicletime,
        // Booking type
        bookingType: updatedBooking.bookType,
        subscriptionType: updatedBooking.subsctiptiontype,
        subscriptionEndDate: updatedBooking.subsctiptionenddate,
        sts: updatedBooking.sts || null, // Store sts from booking
        paymentMode: updatedBooking.paymentMode,
        // Transaction date
        transactionDateString: exitvehicledate,
        status: 'active',
        invoiceId: updatedBooking.invoiceid,
        completedAt: new Date(),
        settlemtstatus: 'pending'
      });

      await bookingTransaction.save();
      console.log(`[${new Date().toISOString()}] ✅ BookingTransaction created for booking ${updatedBooking._id}`);
    } catch (transactionErr) {
      console.error(`[${new Date().toISOString()}] ❌ Error creating BookingTransaction:`, transactionErr);
      // Don't fail the request if transaction creation fails, but log it
    }

    if (updatedBooking.mobileNumber) {
      const smsText = `Hi ${updatedBooking.personName || "Customer"}, your vehicle ${updatedBooking.vehicleNumber} has exited from ${updatedBooking.vendorName} on ${updatedBooking.exitvehicledate}. Parking duration ${updatedBooking.hour} hrs. Amount paid ₹${updatedBooking.totalamout}. Thank you for parking with ParkMyWheels.`;

      await sendSMS(
        updatedBooking.mobileNumber,
        smsText,
        process.env.VISPL_TEMPLATE_ID_EXIT || "1207163034300843873"
      );
    }

    // Send Invoice Ready Notification after exit
    try {
      await sendInvoiceReadyNotification(updatedBooking, updatedBooking._id);
    } catch (invoiceErr) {
      console.error(`[${new Date().toISOString()}] ❌ Error sending invoice notification after exit:`, invoiceErr);
    }

    res.status(200).json({
      message: "Booking updated successfully",
      booking: {
        _id: updatedBooking._id.toString(), // Include booking ID for feedback
        amount: updatedBooking.amount,
        hour: updatedBooking.hour,
        gstamout: updatedBooking.gstamout,
        totalamout: updatedBooking.totalamout,
        handlingfee: updatedBooking.handlingfee,
        releasefee: updatedBooking.releasefee,
        recievableamount: updatedBooking.recievableamount,
        payableamout: updatedBooking.payableamout,
        exitvehicledate: updatedBooking.exitvehicledate,
        exitvehicletime: updatedBooking.exitvehicletime,
        status: updatedBooking.status,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

async function sendSMS(to, text, dltContentId) {
  const smsParams = {
    username: process.env.VISPL_USERNAME || "Vayusutha.trans",
    password: process.env.VISPL_PASSWORD || "pdizP",
    unicode: "true", // enable for ₹ symbol
    from: process.env.VISPL_SENDER_ID || "PRMYWH",
    to,
    text,
    dltContentId,
  };

  try {
    const smsResponse = await axios.post(
      "https://pgapi.vispl.in/fe/api/v1/send",
      qs.stringify(smsParams),
      { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
    );

    console.log("📬 SMS API Response:", smsResponse.data);
  } catch (err) {
    console.error("📛 SMS sending error:", err.response?.data || err.message || err);
  }
}

// ------------------------------------------------------------------
// Helper function: Send Invoice Ready Notification
// ------------------------------------------------------------------
const sendInvoiceReadyNotification = async (booking, bookingId) => {
  try {
    const invoiceId = booking.invoiceid || booking.invoice || bookingId || booking._id;
    const title = "GST Invoice Ready";
    const message = `Your invoice for ${invoiceId} is ready. Download now.`;

    const now = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    const [datePart, timePart] = now.split(", ");
    const [day, month, year] = datePart.split("/");
    const notificationdtime = `${day}-${month}-${year} ${timePart}`;

    // Save notification to database
    try {
      const notification = new Notification({
        vendorId: booking.vendorId || "",
        userId: booking.userid || "",
        bookingId: String(bookingId),
        title,
        message,
        vehicleType: booking.vehicleType || "",
        vehicleNumber: booking.vehicleNumber || "",
        sts: "invoice_ready",
        bookingtype: booking.bookType || booking.sts || "booking",
        status: "info",
        read: false,
        notificationdtime,
        vendorname: booking.vendorName || "",
      });
      await notification.save();
      console.log(`[${new Date().toISOString()}] ✅ Invoice ready notification saved for booking ${bookingId}`);
    } catch (notifErr) {
      console.error(`[${new Date().toISOString()}] ❌ Failed to save invoice notification for booking ${bookingId}:`, notifErr);
    }

    // Send FCM notification to customer
    if (booking.userid) {
      try {
        const user = await userModel.findOne(
          { uuid: booking.userid },
          { userfcmTokens: 1, userMobile: 1 }
        );

        if (!user) {
          // Try alternative user ID fields
          const user2 = await userModel.findOne(
            { _id: booking.userid },
            { userfcmTokens: 1, userMobile: 1 }
          );
          if (!user2) {
            const user3 = await userModel.findOne(
              { userid: booking.userid },
              { userfcmTokens: 1, userMobile: 1 }
            );
            if (user3) {
              const tokens = user3.userfcmTokens || [];
              if (tokens.length > 0) {
                const fcmPayload = {
                  notification: { title, body: message },
                  android: { notification: { sound: "default", priority: "high" } },
                  apns: { payload: { aps: { sound: "default" } } },
                  data: {
                    bookingId: String(bookingId),
                    invoiceId: String(invoiceId),
                    type: "invoice_ready",
                    bookingType: booking.bookType || booking.sts || "booking",
                  },
                };

                const invalidTokens = [];
                for (const token of tokens) {
                  try {
                    await admin.messaging().send({ ...fcmPayload, token });
                    console.log(`[${new Date().toISOString()}] ✅ Invoice FCM sent to customer for booking ${bookingId}`);
                  } catch (fcmErr) {
                    if (fcmErr?.errorInfo?.code === "messaging/registration-token-not-registered") {
                      invalidTokens.push(token);
                    }
                    console.error(`[${new Date().toISOString()}] ❌ FCM error for invoice notification:`, fcmErr?.errorInfo?.code || fcmErr?.message);
                  }
                }

                if (invalidTokens.length > 0) {
                  await userModel.updateOne(
                    { userid: booking.userid },
                    { $pull: { userfcmTokens: { $in: invalidTokens } } }
                  );
                }
              }
            }
          } else {
            const tokens = user2.userfcmTokens || [];
            if (tokens.length > 0) {
              const fcmPayload = {
                notification: { title, body: message },
                android: { notification: { sound: "default", priority: "high" } },
                apns: { payload: { aps: { sound: "default" } } },
                data: {
                  bookingId: String(bookingId),
                  invoiceId: String(invoiceId),
                  type: "invoice_ready",
                  bookingType: booking.bookType || booking.sts || "booking",
                },
              };

              const invalidTokens = [];
              for (const token of tokens) {
                try {
                  await admin.messaging().send({ ...fcmPayload, token });
                  console.log(`[${new Date().toISOString()}] ✅ Invoice FCM sent to customer for booking ${bookingId}`);
                } catch (fcmErr) {
                  if (fcmErr?.errorInfo?.code === "messaging/registration-token-not-registered") {
                    invalidTokens.push(token);
                  }
                  console.error(`[${new Date().toISOString()}] ❌ FCM error for invoice notification:`, fcmErr?.errorInfo?.code || fcmErr?.message);
                }
              }

              if (invalidTokens.length > 0) {
                await userModel.updateOne(
                  { _id: booking.userid },
                  { $pull: { userfcmTokens: { $in: invalidTokens } } }
                );
              }
            }
          }
        } else {
          const tokens = user.userfcmTokens || [];
          if (tokens.length > 0) {
            const fcmPayload = {
              notification: { title, body: message },
              android: { notification: { sound: "default", priority: "high" } },
              apns: { payload: { aps: { sound: "default" } } },
              data: {
                bookingId: String(bookingId),
                invoiceId: String(invoiceId),
                type: "invoice_ready",
                bookingType: booking.bookType || booking.sts || "booking",
              },
            };

            const invalidTokens = [];
            for (const token of tokens) {
              try {
                await admin.messaging().send({ ...fcmPayload, token });
                console.log(`[${new Date().toISOString()}] ✅ Invoice FCM sent to customer for booking ${bookingId}`);
              } catch (fcmErr) {
                if (fcmErr?.errorInfo?.code === "messaging/registration-token-not-registered") {
                  invalidTokens.push(token);
                }
                console.error(`[${new Date().toISOString()}] ❌ FCM error for invoice notification:`, fcmErr?.errorInfo?.code || fcmErr?.message);
              }
            }

            if (invalidTokens.length > 0) {
              await userModel.updateOne(
                { uuid: booking.userid },
                { $pull: { userfcmTokens: { $in: invalidTokens } } }
              );
            }
          } else {
            console.log(`[${new Date().toISOString()}] ⚠️ No FCM tokens found for user ${booking.userid} (booking ${bookingId})`);
          }
        }
      } catch (fcmErr) {
        console.error(`[${new Date().toISOString()}] ❌ Error sending invoice FCM notification:`, fcmErr);
      }
    } else {
      console.log(`[${new Date().toISOString()}] ⚠️ No userId found for booking ${bookingId} - skipping invoice FCM`);
    }
  } catch (error) {
    console.error(`[${new Date().toISOString()}] ❌ Error in sendInvoiceReadyNotification:`, error);
  }
};

exports.exitvendorsub = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: "Booking not found" });
    }

    // ✅ Get India date & time (without moment.js)
    const nowInIndia = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    const [datePart, timePart] = nowInIndia.split(", "); // "DD/MM/YYYY", "HH:MM:SS AM/PM"

    // ✅ Convert DD/MM/YYYY → DD-MM-YYYY (with padding)
    const [d, m, y] = datePart.split("/");
    const day = d.padStart(2, '0');
    const month = m.padStart(2, '0');
    const exitvehicledate = `${day}-${month}-${y}`;

    // Format time as "HH:MM AM/PM" (remove seconds if present)
    const parts = timePart.split(" ");
    const ampm = parts[parts.length - 1].toUpperCase(); // Ensure uppercase AM/PM
    const timeOnly = parts.slice(0, -1).join(" ");
    const timeComponents = timeOnly.split(":");
    const hours = timeComponents[0].padStart(2, '0');
    const minutes = timeComponents[1].padStart(2, '0');
    const exitvehicletime = `${hours}:${minutes} ${ampm}`;

    // ✅ Only update status + exit date/time
    booking.status = "COMPLETED";
    booking.exitvehicledate = exitvehicledate;
    booking.exitvehicletime = exitvehicletime;

    // Auto-set payment mode for subscriptions if not set
    if (!booking.paymentMode) {
      booking.paymentMode = booking.userid ? "Online" : "Cash";
    }

    const updatedBooking = await booking.save();

    // Log Activity
    const { logActivity } = require("../../../utils/activityLogger");
    await logActivity({
      req,
      actor: { vendorId: updatedBooking.vendorId },
      actorType: "VENDOR",
      action: "EXITING",
      resourceType: "BOOKING",
      resourceId: updatedBooking._id,
      details: {
        vehicleNumber: updatedBooking.vehicleNumber,
        exitTime: updatedBooking.exitvehicletime
      }
    });

    // Send Invoice Ready Notification after subscription exit
    try {
      await sendInvoiceReadyNotification(updatedBooking, updatedBooking._id);
    } catch (invoiceErr) {
      console.error(`[${new Date().toISOString()}] ❌ Error sending invoice notification after subscription exit:`, invoiceErr);
    }

    res.status(200).json({
      message: "Booking marked as completed",
      booking: {
        exitvehicledate: updatedBooking.exitvehicledate,
        exitvehicletime: updatedBooking.exitvehicletime,
        status: updatedBooking.status,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};


// Suggested backend endpoint for renewal (add this to your Node.js exports)
// exports.renewSubscription = async (req, res) => {
//   try {
//     const {
//       gst_amount,
//       handling_fee,
//       total_additional,
//       new_total_amount,
//       new_subscription_enddate
//     } = req.body;

//     console.log("req.body", req.body)
//     console.log(req.params.id)

//     if (new_total_amount === undefined || new_subscription_enddate === undefined) {
//       return res.status(400).json({ error: "New total amount and new end date are required" });
//     }

//     const booking = await Booking.findById(req.params.id);
//     if (!booking) {
//       return res.status(404).json({ error: "Booking not found" });
//     }

//     // Fetch vendor details
//     const vendor = await vendorModel.findById(booking.vendorId);
//     if (!vendor) {
//       return res.status(404).json({ error: "Vendor not found" });
//     }

//     // Platform fee calculation
//     let platformFeePercentage = 0;
//     if (booking.userid) {
//       platformFeePercentage = parseFloat(vendor.customerplatformfee) || 0;
//     } else {
//       platformFeePercentage = parseFloat(vendor.platformfee) || 0;
//     }

//     platformFeePercentage = Math.ceil(platformFeePercentage);

//     // ✅ Round inputs
//     const roundedNewTotal = Math.ceil(parseFloat(new_total_amount) || 0);
//     const roundedTotalAdditional = total_additional !== undefined
//       ? Math.ceil(parseFloat(total_additional) || 0)
//       : 0;

//     const roundedGstAmount = gst_amount !== undefined
//       ? Math.ceil(parseFloat(gst_amount) || 0)
//       : 0;

//     const roundedHandlingFee = handling_fee !== undefined
//       ? Math.ceil(parseFloat(handling_fee) || 0)
//       : 0;

//     // ==============================
//     // ✅ SINGLE TIME UPDATE LOGIC
//     // ==============================

//     // Only current renewal base amount
//     booking.amount = roundedNewTotal.toFixed(2);

//     // Only current renewal total (base + additional)
//     booking.totalamout = (roundedNewTotal + roundedTotalAdditional).toFixed(2);

//     // Update subscription end date
//     booking.subsctiptionenddate = new_subscription_enddate;

//     // Only current GST & handling (NOT accumulated)
//     booking.gstamout = roundedGstAmount.toFixed(2);
//     booking.handlingfee = roundedHandlingFee.toFixed(2);

//     // Platform fee based only on additional
//     const platformfee = (roundedTotalAdditional * platformFeePercentage) / 100;
//     booking.releasefee = platformfee.toFixed(2);

//     // Receivable = additional - platform fee
//     const additionalReceivable = roundedTotalAdditional - platformfee;

//     booking.recievableamount = additionalReceivable.toFixed(2);

//     // Payable = receivable
//     booking.payableamout = additionalReceivable.toFixed(2);

//     // Tracking fields
//     booking.lastRenewTotal = roundedNewTotal;
//     booking.lastAdditional = roundedTotalAdditional;

//     const updatedBooking = await booking.save();

//     // Create BookingTransaction record
//     try {
//       const nowInIndia = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
//       const [datePart, timePart] = nowInIndia.split(", ");
//       const [day, month, year] = datePart.split("/");
//       const renewalDate = `${day}-${month}-${year}`;

//       const parts = timePart.split(" ");
//       const ampm = parts[parts.length - 1];
//       const timeOnly = parts.slice(0, -1).join(" ");
//       const timeComponents = timeOnly.split(":");
//       const hours = timeComponents[0];
//       const minutes = timeComponents[1];
//       const renewalTime = `${hours}:${minutes} ${ampm}`;

//       const bookingTransaction = new BookingTransaction({
//         bookingId: updatedBooking._id,
//         vendorId: updatedBooking.vendorId,
//         vendorName: updatedBooking.vendorName,
//         userId: updatedBooking.userid,
//         vehicleNumber: updatedBooking.vehicleNumber,
//         vehicleType: updatedBooking.vehicleType,
//         personName: updatedBooking.personName,
//         mobileNumber: updatedBooking.mobileNumber,

//         bookingAmount: roundedNewTotal.toFixed(2),
//         gstAmount: roundedGstAmount.toFixed(2),
//         handlingFee: roundedHandlingFee.toFixed(2),
//         totalAmount: (roundedNewTotal + roundedTotalAdditional).toFixed(2),
//         platformFee: platformfee.toFixed(2),
//         receivableAmount: additionalReceivable.toFixed(2),
//         payableAmount: additionalReceivable.toFixed(2),

//         charges: updatedBooking.charges,
//         vendorCharges: updatedBooking.vendorCharges,
//         allCharges: updatedBooking.allCharges || [],

//         bookingDate: updatedBooking.bookingDate,
//         parkingDate: updatedBooking.parkingDate,
//         exitDate: updatedBooking.exitvehicledate || null,
//         bookingTime: updatedBooking.bookingTime,
//         parkingTime: updatedBooking.parkingTime,
//         exitTime: updatedBooking.exitvehicletime || null,

//         bookingType: updatedBooking.bookType,
//         subscriptionType: updatedBooking.subsctiptiontype,
//         subscriptionEndDate: updatedBooking.subsctiptionenddate,
//         sts: updatedBooking.sts || null,

//         transactionDateString: renewalDate,
//         status: 'active',
//         invoiceId: updatedBooking.invoiceid,
//         completedAt: null,
//         settlemtstatus: 'pending'
//       });

//       await bookingTransaction.save();
//       console.log("✅ BookingTransaction created for renewal");

//     } catch (transactionErr) {
//       console.error("❌ Error creating BookingTransaction:", transactionErr);
//     }

//     // Send Invoice Notification
//     try {
//       await sendInvoiceReadyNotification(updatedBooking, updatedBooking._id);
//     } catch (invoiceErr) {
//       console.error("❌ Error sending invoice notification:", invoiceErr);
//     }

//     res.status(200).json({
//       message: "Subscription renewed successfully",
//       booking: {
//         amount: updatedBooking.amount,
//         totalamout: updatedBooking.totalamout,
//         gstamout: updatedBooking.gstamout,
//         handlingfee: updatedBooking.handlingfee,
//         releasefee: updatedBooking.releasefee,
//         recievableamount: updatedBooking.recievableamount,
//         payableamout: updatedBooking.payableamout,
//         subscriptionenddate: updatedBooking.subsctiptionenddate,
//         lastRenewTotal: updatedBooking.lastRenewTotal,
//         lastAdditional: updatedBooking.lastAdditional,
//       },
//     });

//   } catch (error) {
//     res.status(500).json({ error: error.message });
//   }
// };


exports.renewSubscription = async (req, res) => {
  try {
    const {
      gst_amount,
      handling_fee,
      total_additional,
      new_total_amount,
      new_subscription_enddate
    } = req.body;

    console.log("in app req.body check", req.body);

    if (
      new_total_amount === undefined ||
      new_subscription_enddate === undefined
    ) {
      return res.status(400).json({
        error: "New total amount and new end date are required"
      });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: "Booking not found" });
    }

    if (!isSubscriptionSts(booking.sts)) {
      return res.status(400).json({ error: "Not a subscription booking" });
    }

    const vendor = await vendorModel.findById(booking.vendorId);
    if (!vendor) {
      return res.status(404).json({ error: "Vendor not found" });
    }

    // ==============================
    // Platform Fee %
    // ==============================
    let platformFeePercentage = booking.userid
      ? parseFloat(vendor.customerplatformfee) || 0
      : parseFloat(vendor.platformfee) || 0;

    platformFeePercentage = Math.ceil(platformFeePercentage);

    // ==============================
    // Round Inputs
    // ==============================
    const roundedNewTotal = Math.ceil(parseFloat(new_total_amount) || 0);
    const roundedAdditional = Math.ceil(parseFloat(total_additional) || 0);
    const roundedGst = Math.ceil(parseFloat(gst_amount) || 0);
    const roundedHandling = Math.ceil(parseFloat(handling_fee) || 0);

    // ==============================
    // OLD VALUES
    // ==============================
    const oldAmount = parseFloat(booking.amount) || 0;
    const oldGst = parseFloat(booking.gstamout) || 0;
    const oldHandling = parseFloat(booking.handlingfee) || 0;
    const oldReleaseFee = parseFloat(booking.releasefee) || 0;
    const oldReceivable = parseFloat(booking.recievableamount) || 0;
    const oldPayable = parseFloat(booking.payableamout) || 0;
    const oldTotalAmount = parseFloat(booking.totalamout) || 0;

    // ==============================
    // Platform Fee (ONLY on additional)
    // ==============================
    const platformFee =
      (roundedAdditional * platformFeePercentage) / 100;

    const additionalReceivable =
      roundedAdditional - platformFee;

    // ==============================
    // ✅ ACCUMULATIVE FIELDS
    // ==============================
    booking.amount = (oldAmount + roundedNewTotal).toFixed(2);
    booking.gstamout = (oldGst + roundedGst).toFixed(2);
    booking.handlingfee = (oldHandling + roundedHandling).toFixed(2);
    booking.releasefee = (oldReleaseFee + platformFee).toFixed(2);
    booking.recievableamount = (
      oldReceivable + additionalReceivable
    ).toFixed(2);
    booking.payableamout = (
      oldPayable + additionalReceivable
    ).toFixed(2);

    // ==============================
    // ✅ TOTAL AMOUNT — NOW ACCUMULATIVE
    // ==============================
    booking.totalamout = (
      oldTotalAmount + roundedNewTotal
    ).toFixed(2);

    // Update end date
    booking.subsctiptionenddate = new_subscription_enddate;

    // Tracking
    booking.lastRenewTotal = roundedNewTotal;
    booking.lastAdditional = roundedAdditional;

    const updatedBooking = await booking.save();

    // ==============================
    // Booking Transaction (Audit-safe)
    // ==============================
    try {
      const nowInIndia = new Date().toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata"
      });

      const [datePart, timePart] = nowInIndia.split(", ");
      const [day, month, year] = datePart.split("/");
      const transactionDate = `${day}-${month}-${year}`;

      const bookingTransaction = new BookingTransaction({
        bookingId: updatedBooking._id,
        vendorId: updatedBooking.vendorId,
        vendorName: updatedBooking.vendorName,
        userId: updatedBooking.userid,

        vehicleNumber: updatedBooking.vehicleNumber,
        vehicleType: updatedBooking.vehicleType,
        paymentMode: req.body.paymentMode || "",

        bookingAmount: roundedNewTotal.toFixed(2),
        gstAmount: roundedGst.toFixed(2),
        handlingFee: roundedHandling.toFixed(2),
        totalAmount: (
          roundedNewTotal + roundedAdditional
        ).toFixed(2),

        platformFee: platformFee.toFixed(2),
        receivableAmount: additionalReceivable.toFixed(2),
        payableAmount: additionalReceivable.toFixed(2),

        bookingDate: updatedBooking.bookingDate,
        parkingDate: updatedBooking.parkingDate,
        bookingTime: updatedBooking.bookingTime,
        parkingTime: updatedBooking.parkingTime,

        bookingType: updatedBooking.bookType,
        subscriptionType: updatedBooking.subsctiptiontype,
        subscriptionEndDate: updatedBooking.subsctiptionenddate,
        sts: updatedBooking.sts,

        transactionDateString: transactionDate,
        status: "active",
        invoiceId: updatedBooking.invoiceid,
        settlemtstatus: "pending"
      });

      await bookingTransaction.save();
    } catch (err) {
      console.error("❌ BookingTransaction error:", err);
    }

    // ==============================
    // RESPONSE
    // ==============================
    res.status(200).json({
      message: "Subscription renewed successfully",
      booking: {
        amount: updatedBooking.amount,
        totalamout: updatedBooking.totalamout,
        gstamout: updatedBooking.gstamout,
        handlingfee: updatedBooking.handlingfee,
        releasefee: updatedBooking.releasefee,
        recievableamount: updatedBooking.recievableamount,
        payableamout: updatedBooking.payableamout,
        subscriptionenddate: updatedBooking.subsctiptionenddate
      }
    });

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};




exports.getParkedVehicleCount = async (req, res) => {
  try {
    const { vendorId } = req.params;

    // (debug log removed)

    const trimmedVendorId = vendorId.trim();
    // (debug log removed)

    const aggregationResult = await Booking.aggregate([
      {
        $match: {
          vendorId: trimmedVendorId,
          status: "PARKED"
        }
      },
      {
        $group: {
          _id: "$vehicleType",
          count: { $sum: 1 }
        }
      }
    ]);

    // (debug log removed)

    let response = {
      totalCount: 0,
      Cars: 0,
      Bikes: 0,
      Others: 0
    };

    aggregationResult.forEach(({ _id, count }) => {
      response.totalCount += count;
      if (_id === "Car") {
        response.Cars = count;
      } else if (_id === "Bike") {
        response.Bikes = count;
      } else {
        response.Others += count;
      }
    });

    // (debug log removed)

    res.status(200).json(response);
  } catch (error) {
    console.error("Error fetching parked vehicle count for vendor ID:", vendorId, error);
    res.status(500).json({ error: error.message });
  }
};

exports.getAvailableSlotCount = async (req, res) => {
  try {
    const { vendorId } = req.params;

    console.log("Received Vendor ID:", vendorId);
    const trimmedVendorId = vendorId.trim();

    console.log("Trimmed Vendor ID:", trimmedVendorId);

    const vendorData = await vendorModel.findOne({ _id: trimmedVendorId }, { parkingEntries: 1 });

    if (!vendorData) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const parkingEntries = vendorData.parkingEntries.reduce((acc, entry) => {
      const type = entry.type.trim();
      acc[type] = parseInt(entry.count) || 0;
      return acc;
    }, {});

    const totalAvailableSlots = {
      Cars: parkingEntries["Cars"] || 0,
      Bikes: parkingEntries["Bikes"] || 0,
      Others: parkingEntries["Others"] || 0
    };

    const aggregationResult = await Booking.aggregate([
      {
        $match: {
          vendorId: trimmedVendorId,
          status: "PARKED"
        }
      },
      {
        $group: {
          _id: "$vehicleType",
          count: { $sum: 1 }
        }
      }
    ]);

    let bookedSlots = {
      Cars: 0,
      Bikes: 0,
      Others: 0
    };

    aggregationResult.forEach(({ _id, count }) => {
      if (_id === "Car") {
        bookedSlots.Cars = count;
      } else if (_id === "Bike") {
        bookedSlots.Bikes = count;
      } else {
        bookedSlots.Others = count;
      }
    });

    const availableSlots = {
      Cars: totalAvailableSlots.Cars - bookedSlots.Cars,
      Bikes: totalAvailableSlots.Bikes - bookedSlots.Bikes,
      Others: totalAvailableSlots.Others - bookedSlots.Others
    };

    availableSlots.Cars = Math.max(availableSlots.Cars, 0);
    availableSlots.Bikes = Math.max(availableSlots.Bikes, 0);
    availableSlots.Others = Math.max(availableSlots.Others, 0);

    return res.status(200).json({
      totalCount: availableSlots.Cars + availableSlots.Bikes + availableSlots.Others,
      Cars: availableSlots.Cars,
      Bikes: availableSlots.Bikes,
      Others: availableSlots.Others
    });

  } catch (error) {
    console.error("Error fetching available slot count for vendor ID:", req.params.vendorId, error);
    res.status(500).json({ error: error.message });
  }
};

/**
 * GET /vendor/dashboard-slots/:vendorId
 * Returns total, parked, and available slot counts for Cars / Bikes / Others
 * in a single response — replaces the 3 separate endpoints the dashboard was calling.
 */
exports.getDashboardSlots = async (req, res) => {
  try {
    const vendorId = req.params.vendorId?.trim();
    if (!vendorId) {
      return res.status(400).json({ success: false, message: "Vendor ID is required" });
    }

    // Run both DB queries in parallel
    const [vendorData, parkedAgg] = await Promise.all([
      vendorModel.findOne({ _id: vendorId }, { parkingEntries: 1 }),
      Booking.aggregate([
        { $match: { vendorId, status: "PARKED" } },
        { $group: { _id: "$vehicleType", count: { $sum: 1 } } }
      ])
    ]);

    if (!vendorData) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }

    // Build total slots from parkingEntries
    const total = { Cars: 0, Bikes: 0, Others: 0 };
    (vendorData.parkingEntries || []).forEach(entry => {
      const type = entry.type?.trim();
      const count = parseInt(entry.count) || 0;
      if (type === "Cars") total.Cars = count;
      else if (type === "Bikes") total.Bikes = count;
      else total.Others += count;
    });

    // Build parked counts from aggregation
    const parked = { Cars: 0, Bikes: 0, Others: 0 };
    parkedAgg.forEach(({ _id, count }) => {
      if (_id === "Car") parked.Cars = count;
      else if (_id === "Bike") parked.Bikes = count;
      else parked.Others += count;
    });

    // Available = total - parked (min 0)
    const available = {
      Cars: Math.max(total.Cars - parked.Cars, 0),
      Bikes: Math.max(total.Bikes - parked.Bikes, 0),
      Others: Math.max(total.Others - parked.Others, 0),
    };

    return res.status(200).json({
      success: true,
      total,
      parked,
      available,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

exports.getReceivableAmount = async (req, res) => {
  try {
    const { vendorId } = req.params;
    if (!vendorId) {
      return res.status(400).json({ success: false, message: "Vendor ID is required" });
    }
    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }

    const platformFeePercentage = parseFloat(vendor.platformfee) || 0;
    const completedBookings = await Booking.find({ vendorId, status: "COMPLETED" });

    if (completedBookings.length === 0) {
      return res.status(404).json({ success: false, message: "No completed bookings found" });
    }
    const bookingsWithUpdatedPlatformFee = await Promise.all(
      completedBookings.map(async (booking) => {
        const amount = parseFloat(booking.amount);
        const platformfee = (amount * platformFeePercentage) / 100;
        const receivableAmount = amount - platformfee;
        booking.platformfee = platformfee.toFixed(2);
        await booking.save();

        return {
          _id: booking._id,
          amount,
          platformfee: booking.platformfee,
          receivableAmount: receivableAmount.toFixed(2),
          amount: booking.amount,
          gstamout: booking.gstamout,
          totalamout: booking.totalamout,
          handlingfee: booking.handlingfee,
          vehicleNumber: booking.vehicleNumber,
          vehicleType: booking.vehicleType,
          bookingDate: booking.bookingDate,
          parkingDate: booking.parkingDate,
          parkingTime: booking.parkingTime,
        };
      })
    );
    const totalAmount = bookingsWithUpdatedPlatformFee.reduce((sum, b) => sum + parseFloat(b.amount), 0);
    const totalReceivable = bookingsWithUpdatedPlatformFee.reduce((sum, b) => sum + parseFloat(b.receivableAmount), 0);
    res.status(200).json({
      success: true,
      message: "Platform fees updated and receivable amounts calculated successfully",
      data: {
        platformFeePercentage,
        totalAmount: totalAmount.toFixed(2),
        totalReceivable: totalReceivable.toFixed(2),
        bookings: bookingsWithUpdatedPlatformFee,
      },
    });
  } catch (error) {
    console.error("Error updating platform fees:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getUserCancelledCount = async (req, res) => {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "User ID is required"
      });
    }

    const cancelledCount = await Booking.countDocuments({
      userid: userId,
      status: "Cancelled"
    });

    res.status(200).json({
      success: true,
      totalCancelledCount: cancelledCount
    });

  } catch (error) {
    console.error("Error fetching cancelled count:", error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
// GET /api/parking/vendors/summary
exports.getVendorParkingSummaryByType = async (req, res) => {
  try {
    const { vendorId, vehicleType } = req.query;

    // 1. Validation
    if (!vendorId || !vehicleType) {
      return res.status(400).json({ error: "vendorId and vehicleType are required" });
    }

    // 2. Fetch vendor
    const vendor = await vendorModel.findById(
      vendorId,
      { _id: 1, vendorName: 1, parkingEntries: 1 }
    );

    if (!vendor) {
      return res.status(404).json({ error: "Vendor not found" });
    }

    // 3. Build parking entry count map (e.g., "Cars": 20)
    const parkingEntries = vendor.parkingEntries.reduce((acc, entry) => {
      const type = entry.type.trim(); // e.g., "Cars"
      acc[type] = parseInt(entry.count) || 0;
      return acc;
    }, {});

    // 4. Aggregate bookings (e.g., pending Car bookings)
    const bookings = await Booking.aggregate([
      {
        $match: {
          vendorId: vendorId,
          status: "PENDING",
          vehicleType: vehicleType,
        },
      },
      {
        $group: {
          _id: "$vehicleType",
          count: { $sum: 1 },
        },
      },
    ]);

    const bookedCount = bookings.length > 0 ? bookings[0].count : 0;

    // 5. Match pluralized vehicle type to entry map key
    const pluralVehicleType = vehicleType.endsWith("s") ? vehicleType : vehicleType + "s";
    const totalSlots = parkingEntries[pluralVehicleType] || 0;

    const availableSlots = totalSlots - bookedCount;

    // 6. Response
    res.status(200).json({
      availableSlots,
      // You can uncomment below if needed
      // vendorId: vendor._id,
      // vendorName: vendor.vendorName,
      // vehicleType: vehicleType,
      // totalSlots,
      // bookedSlots: bookedCount,
    });

  } catch (error) {
    console.error("Error in getVendorParkingSummaryByType:", error); // Helpful for debugging
    res.status(500).json({ error: error.message });
  }
};

exports.getNotificationsByUser = async (req, res) => {
  try {
    const { uuid } = req.params;

    const notifications = await Notification.find({ userId: uuid }).sort({ createdAt: -1 });

    if (!notifications || notifications.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No notifications found for this user",
      });
    }

    res.status(200).json({
      success: true,
      count: notifications.length,
      notifications,
    });
  } catch (error) {
    console.error("Error fetching notifications:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.clearNotificationById = async (req, res) => {
  try {
    const { notificationId } = req.params;

    const deleted = await Notification.findByIdAndDelete(notificationId);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Notification not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Notification cleared successfully",
    });
  } catch (error) {
    console.error("Error clearing notification:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};
exports.clearAllNotificationsByVendor = async (req, res) => {
  try {
    const { vendorId } = req.params;

    const result = await Notification.deleteMany({ vendorId });

    res.status(200).json({
      success: true,
      message: "All notifications cleared successfully",
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    console.error("Error clearing all notifications:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};
exports.clearUserNotifications = async (req, res) => {
  try {

    console.log("this is clear notification from the app")
    const { uuid } = req.params;

    // Validate UUID
    if (!uuid) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    // Delete all notifications for the user
    const result = await Notification.deleteMany({ userId: uuid });

    // Check if any notifications were deleted
    if (result.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "No notifications found to clear for this user",
      });
    }

    res.status(200).json({
      success: true,
      message: "All notifications cleared successfully",
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    console.error("Error clearing user notifications:", error);
    res.status(500).json({
      success: false,
      message: `Failed to clear notifications: ${error.message}`,
    });
  }
};
exports.getVendorcBookingDetails = async (req, res) => {
  try {
    const { vendorId } = req.params;

    if (!vendorId) {
      return res.status(400).json({ success: false, message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }

    // Fetch transactions from BookingTransaction with userId and settlement pending - no status filter
    const transactions = await BookingTransaction.find({
      vendorId,
      userId: { $exists: true, $ne: null, $ne: "" },
      settlemtstatus: { $regex: /^pending$/i }
    });

    if (transactions.length === 0) {
      return res.status(404).json({ success: false, message: "No unsettled transactions found" });
    }

    const bookingData = transactions.map((t) => ({
      _id: t._id,
      userid: t.userId || null,
      vendorId: t.vendorId || null,
      vendorName: t.vendorName || null,
      vehicleType: t.vehicleType || null,
      vehicleNumber: t.vehicleNumber || null,
      personName: t.personName || null,
      mobileNumber: t.mobileNumber || null,
      carType: null, // Not stored in BookingTransaction

      status: t.status || null,
      bookingDate: t.bookingDate || null,
      bookingTime: t.bookingTime || null,
      parkingDate: t.parkingDate || null,
      parkingTime: t.parkingTime || null,
      exitvehicledate: t.exitDate || null,
      exitvehicletime: t.exitTime || null,
      parkedDate: null, // Not stored in BookingTransaction
      parkedTime: null, // Not stored in BookingTransaction
      tenditivecheckout: null, // Not stored in BookingTransaction
      approvedDate: null, // Not stored in BookingTransaction
      approvedTime: null, // Not stored in BookingTransaction
      cancelledDate: null, // Not stored in BookingTransaction
      cancelledTime: null, // Not stored in BookingTransaction

      amount: t.bookingAmount || "0.00",
      totalamount: t.totalAmount || "0.00",
      gstamount: t.gstAmount || "0.00",
      handlingfee: t.handlingFee || "0.00",
      releasefee: t.platformFee || "0.00",
      recievableamount: t.receivableAmount || "0.00",
      payableamount: t.payableAmount || "0.00",
      settlementstatus: t.settlemtstatus || "pending",

      subscriptiontype: t.subscriptionType || null,
    }));

    return res.status(200).json({
      success: true,
      message: "Transaction details retrieved successfully",
      count: bookingData.length,
      data: bookingData,
    });
  } catch (error) {
    console.error("Error fetching vendor booking details:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};


exports.updateVendorBookingsSettlement = async (req, res) => {
  try {
    const { bookingIds } = req.body;
    const { vendorId } = req.params;

    // Validate inputs
    if (!vendorId) {
      return res.status(400).json({ success: false, message: "Vendor ID is required" });
    }

    if (!Array.isArray(bookingIds) || bookingIds.length === 0) {
      return res.status(400).json({ success: false, message: "Booking IDs array is required and cannot be empty" });
    }

    // (debug logs removed)

    // Verify vendor exists
    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }

    // Fetch transactions from BookingTransaction to calculate totals
    // bookingIds can be either BookingTransaction._id or bookingId (Booking._id)
    // Try to find by _id first, then by bookingId if not found
    let transactions = await BookingTransaction.find({
      _id: { $in: bookingIds },
      vendorId,
      settlemtstatus: { $regex: /^pending$/i }
    });

    // If not found by _id, try finding by bookingId
    if (transactions.length === 0) {
      transactions = await BookingTransaction.find({
        bookingId: { $in: bookingIds },
        vendorId,
        settlemtstatus: { $regex: /^pending$/i }
      });
    }

    // (debug logs removed)

    if (transactions.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No matching transactions found or already settled",
      });
    }

    // Calculate totals
    let totalParkingAmount = 0;
    let totalPlatformFee = 0;
    let totalGst = 0;
    let totalReceivableAmount = 0;

    const bookingDetails = transactions.map((t) => {
      const amount = parseFloat(t.bookingAmount || "0.00");
      const platformFee = parseFloat(t.platformFee || "0.00");
      const gst = parseFloat(t.gstAmount || "0.00");
      const receivableAmount = parseFloat(t.receivableAmount || "0.00");

      totalParkingAmount += amount;
      totalPlatformFee += platformFee;
      totalGst += gst;
      totalReceivableAmount += receivableAmount;

      return {
        _id: t._id.toString(),
        userid: t.userId || "",
        vendorId: t.vendorId || "",
        amount: t.bookingAmount || "0.00",
        platformfee: t.platformFee || "0.00",
        receivableAmount: t.receivableAmount || "0.00",
        bookingDate: t.bookingDate || "",
        parkingDate: t.parkingDate || "",
        parkingTime: t.parkingTime || "",
        exitvehicledate: t.exitDate || "",
        exitvehicletime: t.exitTime || "",
        vendorName: t.vendorName || "",
        vehicleType: t.vehicleType || "",
        vehicleNumber: t.vehicleNumber || "",
      };
    });

    // Calculate TDS (10% of total receivable amount)
    const tds = (totalReceivableAmount * 0.1).toFixed(2);
    const payableAmount = (totalReceivableAmount - parseFloat(tds)).toFixed(2);

    // Update transactions' settlement status
    const transactionIds = transactions.map(t => t._id);
    const updateResult = await BookingTransaction.updateMany(
      {
        _id: { $in: transactionIds },
        vendorId,
        settlemtstatus: { $regex: /^pending$/i }
      },
      {
        $set: {
          settlemtstatus: "settled",
          updatedAt: new Date(),
        },
      }
    );

    console.log("✅ Transaction Update Result:", updateResult);

    if (updateResult.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "No matching transactions found or already settled",
      });
    }

    // Create new Settlement document with fallback IDs using Mongo ObjectId
    const newId = new mongoose.Types.ObjectId().toString();
    const orderid = `ORD-${newId.slice(-8)}`;

    const settlement = new Settlement({
      orderid,
      parkingamout: totalParkingAmount.toFixed(2),
      platformfee: totalPlatformFee.toFixed(2),
      gst: totalGst.toFixed(2),
      tds: tds,
      payableammout: payableAmount,
      date: new Date().toISOString().split("T")[0],
      time: new Date().toISOString().split("T")[1].split(".")[0],
      status: "settled",
      settlementid: newId,
      vendorid: vendorId,
      bookingtotal: totalReceivableAmount.toFixed(2),
      bookings: bookingDetails,
    });


    await settlement.save();

    return res.status(200).json({
      success: true,
      message: "Transaction settlement status updated and settlement record created successfully",
      updatedCount: updateResult.modifiedCount,
      matchedCount: updateResult.matchedCount,
      settlementId: settlement.settlementid,
    });
  } catch (error) {
    console.error("❌ Error updating booking settlement status:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
exports.getBookingByIds = async (req, res) => {
  try {
    const bookingId = req.params.id;

    // Validate ObjectId
    if (!bookingId.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({ error: "Invalid booking ID format" });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ error: "Booking not found" });
    }

    res.status(200).json({
      message: "Booking details fetched successfully",
      data: booking
    });
  } catch (error) {
    console.error("Error fetching booking:", error);
    res.status(500).json({ error: "An error occurred while fetching the booking" });
  }
};



// exports.getReceivableAmountByUser = async (req, res) => {
//   try {
//     const { vendorId, userId } = req.params;

//     if (!vendorId) {
//       return res.status(400).json({ success: false, message: "Vendor ID is required" });
//     }

//     const vendor = await vendorModel.findById(vendorId);
//     if (!vendor) {
//       return res.status(404).json({ success: false, message: "Vendor not found" });
//     }



//     // Base filter - fetch from BookingTransaction, no status filter
//     let filter = { vendorId };

//     // Apply user filter if present; otherwise exclude null userIds
//     if (userId) {
//       filter.userId = userId;
//     } else {
//       filter.userId = { $ne: null, $exists: true }; // exclude userId: null
//     }

//     let transactions = await BookingTransaction.find(filter);

//     // If userId is provided but no transactions found, fallback to all vendor transactions with userId
//     if (userId && transactions.length === 0) {
//       transactions = await BookingTransaction.find({ vendorId, userId: { $ne: null, $exists: true } });
//     }

//     if (transactions.length === 0) {
//       return res.status(200).json({ success: true, message: "No transactions found", data: [] });
//     }

//     const bookings = transactions.map((transaction) => {
//       const platformFee = parseFloat(transaction.platformFee || "0.00");
//       const receivableAmount = parseFloat(transaction.receivableAmount || "0.00");

//       return {
//         invoice: null, // Not stored in BookingTransaction
//         username: transaction.personName || null,
//         _id: transaction._id,
//         invoiceid: transaction.invoiceId || null,
//         userid: transaction.userId || null,
//         bookingDate: transaction.bookingDate || null,
//         parkingDate: transaction.parkingDate || null,
//         parkingTime: transaction.parkingTime || null,
//         vehiclenumber: transaction.vehicleNumber || null,
//         exitdate: transaction.exitDate || null,
//         exittime: transaction.exitTime || null,
//         status: transaction.status || null,
//         sts: transaction.subscriptionType || null,
//         otp: null, // Not stored in BookingTransaction
//         vendorname: transaction.vendorName || null,
//         vendorid: transaction.vendorId || null,
//         bookingtype: transaction.bookingType || null,
//         vehicleType: transaction.vehicleType || null,
//         amount: transaction.bookingAmount ? parseFloat(transaction.bookingAmount).toFixed(2) : "0.00",
//         handlingfee: transaction.handlingFee ? parseFloat(transaction.handlingFee).toFixed(2) : "0.00",
//         releasefee: platformFee.toFixed(2),
//         recievableamount: receivableAmount.toFixed(2),
//         payableamout: receivableAmount.toFixed(2),
//         gstamout: transaction.gstAmount || "0.00",
//         totalamout: transaction.totalAmount || "0.00",
//       };
//     });

//     res.status(200).json({
//       success: true,
//       data: bookings,
//     });

//   } catch (error) {
//     console.error("Error fetching receivable amounts:", error);
//     res.status(500).json({ success: false, message: error.message });
//   }
// };


// exports.getReceivableAmountWithPlatformFee = async (req, res) => {
//   try {
//     const { vendorId } = req.params;

//     if (!vendorId) {
//       return res.status(400).json({ success: false, message: "Vendor ID is required" });
//     }

//     const vendor = await vendorModel.findById(vendorId);
//     if (!vendor) {
//       return res.status(404).json({ success: false, message: "Vendor not found" });
//     }



//     // Get all transactions for the vendor where userId is null or not present - no status filter
//     const transactions = await BookingTransaction.find({
//       vendorId,
//       $or: [{ userId: null }, { userId: { $exists: false } }]
//     });

//     if (transactions.length === 0) {
//       return res.status(200).json({
//         success: true,
//         message: "No transactions without userId found",
//         data: []
//       });
//     }

//     const bookings = transactions.map((transaction) => {
//       const platformFee = parseFloat(transaction.platformFee || "0.00");
//       const receivableAmount = parseFloat(transaction.receivableAmount || "0.00");

//       return {
//         invoiceid: transaction.invoiceId || null,
//         invoice: null, // Not stored in BookingTransaction
//         username: transaction.personName || null,
//         _id: transaction._id,
//         userid: transaction.userId || null,
//         bookingDate: transaction.bookingDate || null,
//         parkingDate: transaction.parkingDate || null,
//         parkingTime: transaction.parkingTime || null,
//         vehiclenumber: transaction.vehicleNumber || null,
//         exitdate: transaction.exitDate || null,
//         exittime: transaction.exitTime || null,
//         status: transaction.status || null,
//         sts: transaction.subscriptionType || null,
//         otp: null, // Not stored in BookingTransaction
//         vendorname: transaction.vendorName || null,
//         vendorid: transaction.vendorId || null,
//         bookingtype: transaction.bookingType || null,
//         vehicleType: transaction.vehicleType || null,
//         amount: transaction.bookingAmount ? parseFloat(transaction.bookingAmount).toFixed(2) : "0.00",
//         handlingfee: transaction.handlingFee ? parseFloat(transaction.handlingFee).toFixed(2) : "0.00",
//         releasefee: platformFee.toFixed(2),
//         recievableamount: receivableAmount.toFixed(2),
//         payableamout: receivableAmount.toFixed(2),
//         gstamout: transaction.gstAmount || "0.00",
//         totalamout: transaction.totalAmount || "0.00",
//         handlingFee: transaction.handlingFee || "0.00"
//       };
//     });

//     res.status(200).json({
//       success: true,
//       data: bookings,
//     });

//   } catch (error) {
//     console.error("Error fetching receivable amounts:", error);
//     res.status(500).json({ success: false, message: error.message });
//   }
// };





// --------------TEMP SOLUTION IN TRANSACTIONS------------------------


// exports.getReceivableAmountByUser = async (req, res) => {
//   try {
//     const { vendorId, userId } = req.params;

//     if (!vendorId) {
//       return res.status(400).json({ success: false, message: "Vendor ID is required" });
//     }

//     const vendor = await vendorModel.findById(vendorId);
//     if (!vendor) {
//       return res.status(404).json({ success: false, message: "Vendor not found" });
//     }

//     let matchFilter = { vendorId };

//     if (userId) {
//       matchFilter.userId = userId;
//     } else {
//       matchFilter.userId = { $ne: null, $exists: true };
//     }

//     const transactions = await BookingTransaction.aggregate([
//       { $match: matchFilter },

//       {
//         $addFields: {
//           totalNum: { $toDouble: { $ifNull: ["$totalAmount", "0"] } },
//           receivableNum: { $toDouble: { $ifNull: ["$receivableAmount", "0"] } },
//           hasExit: {
//             $cond: [
//               {
//                 $and: [
//                   { $ne: ["$exitDate", null] },
//                   { $ne: ["$exitTime", null] }
//                 ]
//               },
//               1,
//               0
//             ]
//           }
//         }
//       },

//       {
//         $addFields: {
//           priority: {
//             $cond: [
//               {
//                 $and: [
//                   { $gt: ["$totalNum", 0] },
//                   { $gt: ["$receivableNum", 0] },
//                   { $eq: ["$hasExit", 1] }
//                 ]
//               },
//               1,
//               {
//                 $cond: [
//                   { $gt: ["$totalNum", 0] },
//                   2,
//                   3
//                 ]
//               }
//             ]
//           }
//         }
//       },

//       {
//         $sort: {
//           invoiceId: 1,
//           priority: 1,
//           totalNum: -1,
//           _id: -1
//         }
//       },

//       {
//         $group: {
//           _id: "$invoiceId",
//           bestRecord: { $first: "$$ROOT" }
//         }
//       },

//       { $replaceRoot: { newRoot: "$bestRecord" } }
//     ]);

//     if (!transactions.length) {
//       return res.status(200).json({ success: true, message: "No transactions found", data: [] });
//     }

//     const bookings = transactions.map((transaction) => {
//       const platformFee = parseFloat(transaction.platformFee || "0.00");
//       const receivableAmount = parseFloat(transaction.receivableAmount || "0.00");

//       return {
//         invoice: null,
//         username: transaction.personName || null,
//         _id: transaction._id,
//         invoiceid: transaction.invoiceId || null,
//         userid: transaction.userId || null,
//         bookingDate: transaction.bookingDate || null,
//         parkingDate: transaction.parkingDate || null,
//         parkingTime: transaction.parkingTime || null,
//         vehiclenumber: transaction.vehicleNumber || null,
//         exitdate: transaction.exitDate || null,
//         exittime: transaction.exitTime || null,
//         status: transaction.status || null,
//         sts: transaction.subscriptionType || null,
//         otp: null,
//         vendorname: transaction.vendorName || null,
//         vendorid: transaction.vendorId || null,
//         bookingtype: transaction.bookingType || null,
//         vehicleType: transaction.vehicleType || null,
//         amount: transaction.bookingAmount ? parseFloat(transaction.bookingAmount).toFixed(2) : "0.00",
//         handlingfee: transaction.handlingFee ? parseFloat(transaction.handlingFee).toFixed(2) : "0.00",
//         releasefee: platformFee.toFixed(2),
//         recievableamount: receivableAmount.toFixed(2),
//         payableamout: receivableAmount.toFixed(2),
//         gstamout: transaction.gstAmount || "0.00",
//         totalamout: transaction.totalAmount || "0.00",
//       };
//     });

//     res.status(200).json({ success: true, data: bookings });

//   } catch (error) {
//     console.error("Error fetching receivable amounts:", error);
//     res.status(500).json({ success: false, message: error.message });
//   }
// };




exports.getReceivableAmountByUser = async (req, res) => {
  try {
    const { vendorId, userId } = req.params;
    const { subunitId, includeSubunits, status } = req.query;

    if (!vendorId) {
      return res.status(400).json({ success: false, message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }

    let matchFilter = {};

    // Apply Subunit filter logic
    if (subunitId) {
      if (subunitId.includes(",")) {
        const ids = subunitId.split(",").map(id => id.trim());
        matchFilter.vendorId = { $in: ids };
      } else {
        matchFilter.vendorId = subunitId;
      }
    } else if (includeSubunits === 'true') {
      const subUnitIds = vendor.subUnits || [];
      matchFilter.vendorId = { $in: [vendorId, ...subUnitIds] };
    } else {
      matchFilter.vendorId = vendorId;
    }

    // Filter by specific user if provided; otherwise return all bookings (both user and vendor-created)
    if (userId) {
      matchFilter.userId = userId;
    }

    const pipeline = [
      { $match: matchFilter },

      {
        $addFields: {
          totalNum: { $toDouble: { $ifNull: ["$totalAmount", "0"] } },
          receivableNum: { $toDouble: { $ifNull: ["$receivableAmount", "0"] } },
          hasExit: {
            $cond: [
              {
                $and: [
                  { $ne: ["$exitDate", null] },
                  { $ne: ["$exitTime", null] }
                ]
              },
              1,
              0
            ]
          }
        }
      },

      {
        $addFields: {
          priority: {
            $cond: [
              {
                $and: [
                  { $gt: ["$totalNum", 0] },
                  { $gt: ["$receivableNum", 0] },
                  { $eq: ["$hasExit", 1] }
                ]
              },
              1,
              {
                $cond: [
                  { $gt: ["$totalNum", 0] },
                  2,
                  3
                ]
              }
            ]
          }
        }
      },

      {
        $sort: {
          bookingId: 1,
          priority: 1,
          totalNum: -1,
          _id: -1
        }
      },

      {
        $group: {
          _id: "$bookingId",
          bestRecord: { $first: "$$ROOT" }
        }
      },

      { $replaceRoot: { newRoot: "$bestRecord" } },

      {
        $lookup: {
          from: "bookings",
          localField: "bookingId",
          foreignField: "_id",
          as: "bookingDetails"
        }
      },

      {
        $project: {
          _id: 1,
          personName: 1,
          bookingId: 1,
          invoiceId: 1,
          userId: 1,
          bookingDate: 1,
          parkingDate: 1,
          parkingTime: 1,
          vehicleNumber: 1,
          exitDate: 1,
          exitTime: 1,
          exitvehicledate: { $arrayElemAt: ["$bookingDetails.exitvehicledate", 0] },
          exitvehicletime: { $arrayElemAt: ["$bookingDetails.exitvehicletime", 0] },
          duration: { $arrayElemAt: ["$bookingDetails.hour", 0] },
          status: 1,
          bookingStatus: { $arrayElemAt: ["$bookingDetails.status", 0] },
          valetDriverName: { $arrayElemAt: ["$bookingDetails.valetDriverName", 0] },
          subscriptionType: 1,
          vendorName: 1,
          vendorId: 1,
          bookingType: 1,
          vehicleType: 1,
          bookingAmount: 1,
          handlingFee: 1,
          platformFee: 1,
          receivableAmount: 1,
          gstAmount: 1,
          totalAmount: 1
        }
      }
    ];

    if (status) {
      const statuses = status.split(",").map(s => s.trim().toLowerCase());
      pipeline.push({
        $match: {
          bookingStatus: { $in: statuses.map(s => new RegExp(`^${s}$`, 'i')) }
        }
      });
    }

    const transactions = await BookingTransaction.aggregate(pipeline);

    if (!transactions.length) {
      return res.status(200).json({ success: true, message: "No transactions found", data: [] });
    }

    const bookings = transactions.map((transaction) => {
      const platformFee = parseFloat(transaction.platformFee || "0.00");
      const receivableAmount = parseFloat(transaction.receivableAmount || "0.00");

      return {
        invoice: null,
        username: transaction.personName || null,
        valetDriverName: transaction.valetDriverName || null,
        _id: transaction._id,
        bookingId: transaction.bookingId || null,
        invoiceid: transaction.invoiceId || null,
        userid: transaction.userId || null,
        bookingDate: transaction.bookingDate || null,
        parkingDate: transaction.parkingDate || null,
        parkingTime: transaction.parkingTime || null,
        vehiclenumber: transaction.vehicleNumber || null,
        exitdate: transaction.exitDate || null,
        exittime: transaction.exitTime || null,
        status: transaction.bookingStatus || transaction.status || null,
        sts: transaction.subscriptionType || null,
        otp: null,
        vendorname: transaction.vendorName || null,
        vendorid: transaction.vendorId || null,
        bookingtype: transaction.bookingType || null,
        vehicleType: transaction.vehicleType || null,
        amount: transaction.bookingAmount ? parseFloat(transaction.bookingAmount).toFixed(2) : "0.00",
        handlingfee: transaction.handlingFee ? parseFloat(transaction.handlingFee).toFixed(2) : "0.00",
        releasefee: platformFee.toFixed(2),
        recievableamount: receivableAmount.toFixed(2),
        payableamout: receivableAmount.toFixed(2),
        gstamout: transaction.gstAmount || "0.00",
        totalamout: transaction.totalAmount || "0.00",
      };
    });

    res.status(200).json({ success: true, data: bookings });

  } catch (error) {
    console.error("Error fetching receivable amounts:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};





// exports.getReceivableAmountWithPlatformFee = async (req, res) => {
//   try {
//     const { vendorId } = req.params;

//     if (!vendorId) {
//       return res.status(400).json({ success: false, message: "Vendor ID is required" });
//     }

//     const vendor = await vendorModel.findById(vendorId);
//     if (!vendor) {
//       return res.status(404).json({ success: false, message: "Vendor not found" });
//     }

//     const transactions = await BookingTransaction.aggregate([
//       {
//         $match: {
//           vendorId,
//           $or: [{ userId: null }, { userId: { $exists: false } }]
//         }
//       },

//       {
//         $addFields: {
//           totalNum: { $toDouble: { $ifNull: ["$totalAmount", "0"] } },
//           receivableNum: { $toDouble: { $ifNull: ["$receivableAmount", "0"] } },
//           hasExit: {
//             $cond: [
//               {
//                 $and: [
//                   { $ne: ["$exitDate", null] },
//                   { $ne: ["$exitTime", null] }
//                 ]
//               },
//               1,
//               0
//             ]
//           }
//         }
//       },

//       {
//         $addFields: {
//           priority: {
//             $cond: [
//               {
//                 $and: [
//                   { $gt: ["$totalNum", 0] },
//                   { $gt: ["$receivableNum", 0] },
//                   { $eq: ["$hasExit", 1] }
//                 ]
//               },
//               1,
//               {
//                 $cond: [
//                   { $gt: ["$totalNum", 0] },
//                   2,
//                   3
//                 ]
//               }
//             ]
//           }
//         }
//       },

//       {
//         $sort: {
//           invoiceId: 1,
//           priority: 1,
//           totalNum: -1,
//           _id: -1
//         }
//       },

//       {
//         $group: {
//           _id: "$invoiceId",
//           bestRecord: { $first: "$$ROOT" }
//         }
//       },

//       { $replaceRoot: { newRoot: "$bestRecord" } }
//     ]);

//     if (!transactions.length) {
//       return res.status(200).json({
//         success: true,
//         message: "No transactions without userId found",
//         data: []
//       });
//     }

//     const bookings = transactions.map((transaction) => {
//       const platformFee = parseFloat(transaction.platformFee || "0.00");
//       const receivableAmount = parseFloat(transaction.receivableAmount || "0.00");

//       return {
//         invoiceid: transaction.invoiceId || null,
//         invoice: null,
//         username: transaction.personName || null,
//         _id: transaction._id,
//         userid: transaction.userId || null,
//         bookingDate: transaction.bookingDate || null,
//         parkingDate: transaction.parkingDate || null,
//         parkingTime: transaction.parkingTime || null,
//         vehiclenumber: transaction.vehicleNumber || null,
//         exitdate: transaction.exitDate || null,
//         exittime: transaction.exitTime || null,
//         status: transaction.status || null,
//         sts: transaction.subscriptionType || null,
//         otp: null,
//         vendorname: transaction.vendorName || null,
//         vendorid: transaction.vendorId || null,
//         bookingtype: transaction.bookingType || null,
//         vehicleType: transaction.vehicleType || null,
//         amount: transaction.bookingAmount ? parseFloat(transaction.bookingAmount).toFixed(2) : "0.00",
//         handlingfee: transaction.handlingFee ? parseFloat(transaction.handlingFee).toFixed(2) : "0.00",
//         releasefee: platformFee.toFixed(2),
//         recievableamount: receivableAmount.toFixed(2),
//         payableamout: receivableAmount.toFixed(2),
//         gstamout: transaction.gstAmount || "0.00",
//         totalamout: transaction.totalAmount || "0.00",
//         handlingFee: transaction.handlingFee || "0.00"
//       };
//     });

//     res.status(200).json({ success: true, data: bookings });

//   } catch (error) {
//     console.error("Error fetching receivable amounts:", error);
//     res.status(500).json({ success: false, message: error.message });
//   }
// };




// --------------TEMP SOLUTION IN TRANSACTIONS------------------------

exports.getReceivableAmountWithPlatformFee = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { subunitId, includeSubunits, status } = req.query;

    if (!vendorId) {
      return res.status(400).json({ success: false, message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }

    let matchFilter = {};

    // Apply Subunit filter logic
    if (subunitId) {
      if (subunitId.includes(",")) {
        const ids = subunitId.split(",").map(id => id.trim());
        matchFilter.vendorId = { $in: ids };
      } else {
        matchFilter.vendorId = subunitId;
      }
    } else if (includeSubunits === 'true') {
      const subUnitIds = vendor.subUnits || [];
      matchFilter.vendorId = { $in: [vendorId, ...subUnitIds] };
    } else {
      matchFilter.vendorId = vendorId;
    }

    matchFilter.$or = [{ userId: null }, { userId: { $exists: false } }];

    const pipeline = [
      { $match: matchFilter },

      {
        $addFields: {
          totalNum: { $toDouble: { $ifNull: ["$totalAmount", "0"] } },
          receivableNum: { $toDouble: { $ifNull: ["$receivableAmount", "0"] } },
          hasExit: {
            $cond: [
              {
                $and: [
                  { $ne: ["$exitDate", null] },
                  { $ne: ["$exitTime", null] }
                ]
              },
              1,
              0
            ]
          }
        }
      },

      {
        $addFields: {
          priority: {
            $cond: [
              {
                $and: [
                  { $gt: ["$totalNum", 0] },
                  { $gt: ["$receivableNum", 0] },
                  { $eq: ["$hasExit", 1] }
                ]
              },
              1,
              {
                $cond: [
                  { $gt: ["$totalNum", 0] },
                  2,
                  3
                ]
              }
            ]
          }
        }
      },

      {
        $sort: {
          bookingId: 1,
          priority: 1,
          totalNum: -1,
          _id: -1
        }
      },

      {
        $group: {
          _id: "$bookingId",
          bestRecord: { $first: "$$ROOT" }
        }
      },

      { $replaceRoot: { newRoot: "$bestRecord" } },

      {
        $lookup: {
          from: "bookings",
          localField: "bookingId",
          foreignField: "_id",
          as: "bookingDetails"
        }
      },

      {
        $project: {
          _id: 1,
          personName: 1,
          bookingId: 1,
          invoiceId: 1,
          userId: 1,
          bookingDate: 1,
          parkingDate: 1,
          parkingTime: 1,
          vehicleNumber: 1,
          exitDate: 1,
          exitTime: 1,
          status: 1,
          bookingStatus: { $arrayElemAt: ["$bookingDetails.status", 0] },
          subscriptionType: 1,
          vendorName: 1,
          vendorId: 1,
          bookingType: 1,
          vehicleType: 1,
          bookingAmount: 1,
          handlingFee: 1,
          platformFee: 1,
          receivableAmount: 1,
          gstAmount: 1,
          totalAmount: 1
        }
      }
    ];

    if (status) {
      const statuses = status.split(",").map(s => s.trim().toLowerCase());
      pipeline.push({
        $match: {
          bookingStatus: { $in: statuses.map(s => new RegExp(`^${s}$`, 'i')) }
        }
      });
    }

    const transactions = await BookingTransaction.aggregate(pipeline);

    if (!transactions.length) {
      return res.status(200).json({
        success: true,
        message: "No transactions without userId found",
        data: []
      });
    }

    const bookings = transactions.map((transaction) => {
      const platformFee = parseFloat(transaction.platformFee || "0.00");
      const receivableAmount = parseFloat(transaction.receivableAmount || "0.00");

      return {
        invoice: null,
        username: transaction.personName || null,
        _id: transaction._id,
        bookingId: transaction.bookingId || null,
        invoiceid: transaction.invoiceId || null,
        userid: transaction.userId || null,
        bookingDate: transaction.bookingDate || null,
        parkingDate: transaction.parkingDate || null,
        parkingTime: transaction.parkingTime || null,
        vehiclenumber: transaction.vehicleNumber || null,
        exitdate: transaction.exitDate || null,
        exittime: transaction.exitTime || null,
        status: transaction.bookingStatus || transaction.status || null,
        sts: transaction.subscriptionType || null,
        otp: null,
        vendorname: transaction.vendorName || null,
        vendorid: transaction.vendorId || null,
        bookingtype: transaction.bookingType || null,
        vehicleType: transaction.vehicleType || null,
        amount: transaction.bookingAmount ? parseFloat(transaction.bookingAmount).toFixed(2) : "0.00",
        handlingfee: transaction.handlingFee ? parseFloat(transaction.handlingFee).toFixed(2) : "0.00",
        releasefee: platformFee.toFixed(2),
        recievableamount: receivableAmount.toFixed(2),
        payableamout: receivableAmount.toFixed(2),
        gstamout: transaction.gstAmount || "0.00",
        totalamout: transaction.totalAmount || "0.00",
      };
    });

    res.status(200).json({ success: true, data: bookings });

  } catch (error) {
    console.error("Error fetching receivable amounts:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};




exports.setVendorVisibility = async (req, res) => {
  try {
    const { vendorId, visibility } = req.body;

    if (!vendorId || typeof visibility !== "boolean") {
      return res.status(400).json({ message: "vendorId and visibility (boolean) are required" });
    }

    const vendor = await vendorModel.findOne({ vendorId });
    if (!vendor) {
      return res.status(404).json({ message: `No vendor found with vendorId: ${vendorId}` });
    }

    const charges = await Parkingcharges.findOne({ vendorid: vendorId });
    const parking = vendor.parkingEntries || [];

    const carEntry = parking.find(e => e.type.toLowerCase() === "cars");
    const bikeEntry = parking.find(e => e.type.toLowerCase() === "bikes");
    const othersEntry = parking.find(e => e.type.toLowerCase() === "others");

    let errors = [];

    if (visibility === true) {
      // Check availability for each slot
      const carAvailable = carEntry && parseInt(carEntry.count) > 0 && charges?.carenable === "true";
      const bikeAvailable = bikeEntry && parseInt(bikeEntry.count) > 0 && charges?.bikeenable === "true";
      const othersAvailable = othersEntry && parseInt(othersEntry.count) > 0 && charges?.othersenable === "true";

      // At least one slot must be available
      if (!carAvailable && !bikeAvailable && !othersAvailable) {
        errors.push("At least one slot (Car, Bike, or Others) must be available and enabled to set visibility");
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({ message: "Cannot set visibility", errors });
    }

    // Check if visibility is changing from false to true
    const wasVisible = vendor.visibility;
    const isBecomingVisible = !wasVisible && visibility === true;

    // ✅ Update visibility
    vendor.visibility = visibility;

    // If enabling visibility, check and update customer platform fee if needed
    if (visibility === true) {
      const currentCustomerPlatformFee = vendor.customerplatformfee || "";
      const customerPlatformFeeValue = parseFloat(currentCustomerPlatformFee) || 0;

      // If customer platform fee is 0 or empty, set it to 5
      // If customer platform fee is already 10, 15, or any other value, keep it as is
      if (customerPlatformFeeValue === 0 || currentCustomerPlatformFee === "" || currentCustomerPlatformFee === null || currentCustomerPlatformFee === undefined) {
        vendor.customerplatformfee = "5";
        console.log(`[${new Date().toISOString()}] Updated customer platform fee to 5 for vendor ${vendorId} when enabling visibility`);
      } else {
        console.log(`[${new Date().toISOString()}] Keeping existing customer platform fee ${currentCustomerPlatformFee} for vendor ${vendorId}`);
      }
    }

    await vendor.save();

    // If visibility changed to true and vendor is approved, send notifications to all users
    if (isBecomingVisible && vendor.status === "approved") {
      // Import helper function from vendorController
      const { sendNewLocationNotificationToAllUsers } = require("../vendorController");
      await sendNewLocationNotificationToAllUsers(vendor);
    }

    res.status(200).json({
      message: `Vendor visibility updated successfully for vendorId: ${vendorId}`,
      visibility: vendor.visibility
    });

  } catch (error) {
    console.error("Error updating vendor visibility:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};



// const Vendor = require("../models/vendorSchema");

exports.vendorfetch = async (req, res) => {
  try {
    const { vendorId } = req.params;

    const vendorData = await vendorModel.aggregate([
      { $match: { vendorId: vendorId } },
      {
        $lookup: {
          from: "parkingcharges",
          localField: "vendorId",
          foreignField: "vendorid",
          as: "charges"
        }
      },
      {
        $project: {
          vendorName: 1,
          vendorId: 1,
          parkingEntries: 1,
          charges: 1
        }
      }
    ]);

    if (!vendorData || vendorData.length === 0) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    let vendor = vendorData[0];
    let charges = vendor.charges[0] || {};

    // default availability
    let carslots = "not available";
    let bikeslots = "not available";
    let otherslots = "not available";

    // check parking entries
    const carEntry = vendor.parkingEntries.find(e => e.type.toLowerCase() === "cars");
    const bikeEntry = vendor.parkingEntries.find(e => e.type.toLowerCase() === "bikes");
    const othersEntry = vendor.parkingEntries.find(e => e.type.toLowerCase() === "others");

    if (charges.carenable === "true" && carEntry && parseInt(carEntry.count) > 0) {
      carslots = "available";
    }
    if (charges.bikeenable === "true" && bikeEntry && parseInt(bikeEntry.count) > 0) {
      bikeslots = "available";
    }
    if (charges.othersenable === "true" && othersEntry && parseInt(othersEntry.count) > 0) {
      otherslots = "available";
    }

    res.status(200).json({
      vendorName: vendor.vendorName,
      vendorId: vendor.vendorId,
      parkingEntries: vendor.parkingEntries,
      carslots,
      bikeslots,
      otherslots,
      carenable: charges.carenable || "false",
      bikeenable: charges.bikeenable || "false",
      othersenable: charges.othersenable || "false",
      charges: vendor.charges
    });

  } catch (error) {
    console.error("❌ Error fetching vendor details:", error);
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

exports.uploadVehicleImage = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const vehicleImageFiles = req.files?.vehicleImages
      ? (Array.isArray(req.files.vehicleImages) ? req.files.vehicleImages : [req.files.vehicleImages])
      : [];

    if (vehicleImageFiles.length === 0) {
      return res.status(400).json({ message: "No vehicle images provided" });
    }

    const uploadedUrls = [];
    for (const file of vehicleImageFiles) {
      if (file && file.buffer) {
        const url = await uploadImage(file.buffer, "bookings/vehicle-images");
        if (url) uploadedUrls.push(url);
      }
    }

    if (uploadedUrls.length > 0) {
      await Booking.updateOne(
        { _id: bookingId },
        { $push: { vehicleImages: { $each: uploadedUrls } } }
      );
      await BookingTransaction.updateOne(
        { bookingId: bookingId },
        { $push: { vehicleImages: { $each: uploadedUrls } } }
      );
    }

    return res.status(200).json({
      message: "Images uploaded successfully",
      vehicleImages: uploadedUrls,
    });
  } catch (error) {
    console.error("uploadVehicleImage error:", error);
    return res.status(500).json({ error: error.message });
  }
};

exports.getVendorFocBookings = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { fosProvider, vehicleType, search, startDate, endDate, exportAll } = req.query;
    const pageNum = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const isExport = exportAll === "true";

    if (!vendorId) {
      return res.status(400).json({ success: false, message: "Vendor ID is required" });
    }

    const query = { vendorId: String(vendorId), isFos: true };

    if (fosProvider && fosProvider !== "all") query.fosProvider = fosProvider;
    if (vehicleType && vehicleType !== "all") query.vehicleType = new RegExp(`^${vehicleType}$`, "i");
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }
    if (search && String(search).trim()) {
      const regex = new RegExp(String(search).trim(), "i");
      query.$or = [
        { invoiceid: regex },
        { vehicleNumber: regex },
        { personName: regex },
        { mobileNumber: regex },
        { fosProvider: regex },
      ];
    }

    const [totalCount, statsDocs, pagedBookings] = await Promise.all([
      Booking.countDocuments(query),
      Booking.find(query, { hour: 1, fosProvider: 1, fosProofImage: 1, fosProofImages: 1 }).lean(),
      isExport
        ? Booking.find(query).sort({ createdAt: -1 }).lean()
        : Booking.find(query).sort({ createdAt: -1 }).skip((pageNum - 1) * limitNum).limit(limitNum).lean(),
    ]);

    const enrichedBookings = pagedBookings.map((b) => ({
      ...b,
      proofImages: Array.isArray(b.fosProofImages) && b.fosProofImages.length > 0
        ? b.fosProofImages
        : (b.fosProofImage ? [b.fosProofImage] : []),
    }));

    let totalHours = 0;
    let withProofCount = 0;
    const providerSet = new Set();
    statsDocs.forEach((b) => {
      const hrs = parseFloat(b.hour);
      if (!Number.isNaN(hrs)) totalHours += hrs;
      const hasProof = (Array.isArray(b.fosProofImages) && b.fosProofImages.length > 0) || Boolean(b.fosProofImage);
      if (hasProof) withProofCount++;
      if (b.fosProvider) providerSet.add(b.fosProvider);
    });

    return res.status(200).json({
      success: true,
      bookings: enrichedBookings,
      pagination: {
        totalCount,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalCount / limitNum) || 1,
      },
      summary: {
        totalBookings: totalCount,
        totalHours: Number(totalHours.toFixed(2)),
        withProofCount,
        uniqueProviders: providerSet.size,
      },
      providers: Array.from(providerSet).sort(),
    });
  } catch (error) {
    console.error("getVendorFocBookings error:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};
