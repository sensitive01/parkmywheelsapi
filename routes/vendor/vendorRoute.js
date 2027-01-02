const express = require("express");
const multer = require("multer");
require('dotenv').config();
const vendorRoute = express.Router();
const gateController = require("../../controller/vendorController/gateController");
const vendorController = require("../../controller/vendorController/vendorController");
const meetingController = require("../../controller/vendorController/meetingController/meetingController")
const bookingController = require("../../controller/vendorController/bookingController/bookingController")
const vehiclefetchController = require("../../controller/vendorController/vehiclefetchController/vehiclefetchController");
const fetchbyidController = require("../../controller/vendorController/fetchbyidController/fetchBookingsByVendorId");
const fetchbyidControllerFast = require("../../controller/vendorController/fetchbyidController/fetchBookingsByVendorIdFast");
const privacyController = require("../../controller/vendorController/privacyController/privacyController")
const chargesController = require("../../controller/vendorController/chargesController/chargesController")
const bannerController = require("../../controller/vendorController/bannerController/bannerController");
const amenitiesController = require("../../controller/vendorController/amenitiesController/amenitiesController");
const kycController = require("../../controller/vendorController/kycController/kycDetails");
const helpfeedbackController = require("../../controller/vendorController/helpfeedback/helpfeedbackController");
const bankdetailsConroller = require("../../controller/vendorController/bankdetailsController/bankdetailsController");
const agenda = require("../../config/agenda");
const settlementcontroller = require("../../controller/vendorController/settlementController");
const verifyPaymentResponse = require("../../controller/vendorController/transaction/transaction");
const gstcontroler = require("../../controller/vendorController/gstcontroler");
const Plan = require("../../models/planSchema");
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });
const orderController = require("../../controller/vendorController/orderController");
const notificationController = require("../../controller/adminController/notificationController")
const scannerController = require("../../controller/userController/scanner/scannerController")
const reportController = require("../../controller/vendorController/reportController/reportController")
const accountantController = require("../../controller/vendorController/addaccountant/VendorAddNewAccountant")
const valetDriverController = require("../../controller/vendorController/valetDriverController");
const bulkExitController = require("../../controller/vendorController/bookingController/bulkExitController");

// Valet Drivers
vendorRoute.post("/valet-driver", upload.single("proof"), valetDriverController.createValetDriver);
vendorRoute.get("/valet-drivers/:vendorId", valetDriverController.getValetDriversByVendor);
vendorRoute.put("/valet-driver/:driverId", upload.single("proof"), valetDriverController.updateValetDriver);
vendorRoute.delete("/valet-driver/:driverId", valetDriverController.deleteValetDriver);

// Audit Logs
const auditLogController = require("../../controller/vendorController/auditLogController");
vendorRoute.get("/activity-logs/:vendorId", auditLogController.getVendorActivityLogs);
vendorRoute.get("/auth-logs/:vendorId", auditLogController.getVendorAuthLogs);



vendorRoute.post('/requestVehicleReturn', scannerController.requestVehicleReturn);






vendorRoute.get("/fetchnotification/:vendorId", notificationController.getNotificationsByVendorWeb);


vendorRoute.get("/fetchnotification-in-web/:vendorId", notificationController.getNotificationsByVendorWeb);


vendorRoute.post("/forgotpassword", vendorController.vendorForgotPassword);
vendorRoute.post("/verify-otp", vendorController.verifyOTP);
vendorRoute.post("/resend-otp", vendorController.vendorForgotPassword);
vendorRoute.post("/change-password", vendorController.vendorChangePassword);
vendorRoute.get("/fetchsubscription/:vendorId", vendorController.fetchVendorSubscription);
vendorRoute.get("/fetchbusinesshours/:vendorId", vendorController.fetchhours);


vendorRoute.put("/updatehours/:vendorId", vendorController.updateVendorHours);


vendorRoute.post("/createmeeting", meetingController.create);
vendorRoute.get("/fetchmeeting/:id", meetingController.getMeetingsByVendor);
vendorRoute.put("/updatemeeting/:id", meetingController.updateMeeting);
vendorRoute.delete("/deletemeeting/:id", meetingController.deleteMeeting);

vendorRoute.get("/checkduplicatebooking", bookingController.checkDuplicateBooking);
vendorRoute.post("/createbooking", bookingController.createBooking);
vendorRoute.post("/vendorcreatebooking", bookingController.vendorcreateBooking);
vendorRoute.post("/livebooking", bookingController.livecreateBooking);
vendorRoute.post("/upload-vehicle-image/:bookingId", upload.fields([{ name: "vehicleImages", maxCount: 10 }]), bookingController.uploadVehicleImage);
vendorRoute.post("/machinecreatebooking", (req, res, next) => {

  const contentType = (req.headers["content-type"] || "").toLowerCase();
  if (contentType.includes("multipart/form-data")) {
    return upload.fields([{ name: "vehicleImages", maxCount: 10 }])(req, res, (err) => {
      if (err) {
        console.error("Multer error for machinecreatebooking:", err);
        return res.status(400).json({
          message: "File upload error",
          error: err.code === "LIMIT_FILE_SIZE" ? "File too large" : err.message || "Invalid file upload"
        });
      }
      next();
    });
  }
  next();
}, bookingController.machinecreatebooking);
vendorRoute.get("/getbookingdata/:id", bookingController.getBookingsByVendorId);
vendorRoute.get("/getbookingdata/:id/:vehicleType/onparking", bookingController.getOnParkingBookingsByVehicleType);
vendorRoute.get("/getbookingdata/:id/:vehicleType/completed", bookingController.getCompletedBookingsByVehicleType);
vendorRoute.get("/getbookingdata/:id/:vehicleType", bookingController.getBookingsByVehicleType);
vendorRoute.get("/fetchbookingforsummary/:id", bookingController.fetchbookingforsummary);
vendorRoute.get("/getparkedbooking/:id", bookingController.getBookingsparked);


vendorRoute.get("/subget/:id", bookingController.withoutsubgetBookingsByuserid);
vendorRoute.get("/getbookinguserid/:id", bookingController.getBookingsByuserid);

vendorRoute.get("/fetchmonthlybook/:id", bookingController.fetchmonthlysubuser);

vendorRoute.get("/getbooking/:id", bookingController.getBookingById);
vendorRoute.get("/foc-bookings/:vendorId", bookingController.getVendorFocBookings);
vendorRoute.get("/bookings", bookingController.getAllBookings);
vendorRoute.get("/booking-filters", bookingController.getBookingFilterOptions);
vendorRoute.delete("/deletebooking/:id", bookingController.deleteBooking);
vendorRoute.post("/deletebookings/bulk", bookingController.deleteBookingsBulk);
vendorRoute.post("/bookings/bulk-exit", bulkExitController.bulkExitBookings);
vendorRoute.put("/update/:id", bookingController.updateBooking);
vendorRoute.put("/exitvehicle/:id", upload.array("fosProofImage", 10), bookingController.updateBookingAmountAndHour);
vendorRoute.put("/renewmonthl/:id", bookingController.renewSubscription);
vendorRoute.put("/exitvendorsubscription/:id", bookingController.exitvendorsub);
//kdhfhd
vendorRoute.get("/fetch/:vendorId", bookingController.vendorfetch);
vendorRoute.get("/fetchbookingtransaction/:vendorId", bookingController.getReceivableAmount);
vendorRoute.get("/userbookingtrans/:vendorId", bookingController.getReceivableAmountByUser);
vendorRoute.get("/nonuserbookings/:vendorId", bookingController.getReceivableAmountWithPlatformFee);
vendorRoute.get("/calculate-exit/:id", bookingController.calculateExitCharges);
vendorRoute.get("/fast-exit-data/:bookingId", bookingController.fastExitData);
vendorRoute.get("/fast-summary/:id", bookingController.fastSummaryBookings);
vendorRoute.get("/fast-transactions/:vendorId", bookingController.fastTransactions);
vendorRoute.get("/fast-manage/:vendorId", bookingController.fastManageBookings);
vendorRoute.get("/fast-subscriptions/:vendorId", bookingController.fastSubscriptionBookings);
vendorRoute.get("/fast-requests/:vendorId", bookingController.fastRequestBookings);
vendorRoute.get("/getsearchablebooking/:id", bookingController.getSearchableBookings);
vendorRoute.get("/searchscreen/:id", bookingController.getSearchScreenBookings);
vendorRoute.get("/fetchbookingsbyvendorid-fast/:id", fetchbyidControllerFast.fetchBookingsByVendorIdFast);

vendorRoute.get("/bookedslots/:vendorId", bookingController.getParkedVehicleCount);
vendorRoute.get("/availableslots/:vendorId", bookingController.getAvailableSlotCount);
vendorRoute.get("/dashboard-slots/:vendorId", bookingController.getDashboardSlots);
vendorRoute.get("/bookavailability", bookingController.getVendorParkingSummaryByType);

vendorRoute.post("/addparkingcharges", chargesController.parkingCharges);
vendorRoute.get("/getchargesdata/:id", chargesController.getChargesbyId);
vendorRoute.get("/getchargesbycategoryandtype/:vendorid/:category/:chargeid", chargesController.getChargesByCategoryAndType);
vendorRoute.get("/explorecharge/:id", chargesController.Explorecharge);

vendorRoute.put("/upadatefulldaycar/:vendorId", chargesController.updateExtraParkingDataCar)
vendorRoute.put("/upadatefulldaybike/:vendorId", chargesController.updateExtraParkingDataBike)
vendorRoute.put("/upadatefulldayothers/:vendorId", chargesController.updateExtraParkingDataOthers)
vendorRoute.get("/getfullday/:vendorId", chargesController.getFullDayModes)
vendorRoute.get('/fetchenable/:vendorId', chargesController.getEnabledVehicles);

// Update carenable flag
vendorRoute.put('/updateenable/:vendorId', chargesController.updateEnabledVehicles);

// Toggle states endpoints
vendorRoute.get('/get-toggle-states/:vendorId', vendorController.getToggleStates);
vendorRoute.put('/update-toggle-states/:vendorId', vendorController.updateToggleStates);
vendorRoute.put('/updatebottom/:vendorId', chargesController.updatelistv);


vendorRoute.get("/privacy/:id", privacyController.getPrivacyPolicy)

vendorRoute.post("/update-status", bookingController.updateBookingStatus)


vendorRoute.post("/createbanner", upload.fields([{ name: 'image', maxCount: 1 }]), bannerController.createBanner)
vendorRoute.get("/getbanner", bannerController.getBanners)


vendorRoute.post("/amenities", amenitiesController.addAmenitiesData)
vendorRoute.get("/getamenitiesdata/:id", amenitiesController.getAmenitiesData)
vendorRoute.put("/updateamenitiesdata/:id", amenitiesController.updateAmenitiesData)
vendorRoute.put("/updateparkingentries/:id", amenitiesController.updateParkingEntries)
vendorRoute.get("/fetchmonth/:id/:vehicleType", chargesController.fetchbookmonth);
vendorRoute.put("/bulk-update-charges", chargesController.bulkAddVendorAmount);
vendorRoute.put("/approvebooking/:id", bookingController.updateApproveBooking);
vendorRoute.put("/cancelbooking/:id", bookingController.updateCancelBooking);
vendorRoute.put("/approvedcancelbooking/:id", bookingController.updateApprovedCancelBooking);
vendorRoute.put("/allowparking/:id", bookingController.allowParking);
vendorRoute.put("/qrallowpark/:id", bookingController.directallowParking);

vendorRoute.put("/usercancelbooking/:id", bookingController.userupdateCancelBooking);
////////////////////
vendorRoute.put("/changevisibility", bookingController.setVendorVisibility);

vendorRoute.get("/fetchbookingsbyvendorid/:id", fetchbyidController.fetchBookingsByVendorId);

vendorRoute.get("/vendortotalparking/:id", vehiclefetchController.fetchParkingData);

vendorRoute.post(
  "/spaceregister",
  upload.single("image"),
  vendorController.myspacereg
);
vendorRoute.post(
  "/signup",
  upload.single("image"),
  vendorController.vendorSignup
);
vendorRoute.post("/login", vendorController.vendorLogin);
vendorRoute.post("/accountant/login", vendorController.accountantLogin);
vendorRoute.put("/newuser", vendorController.updateVendor);




vendorRoute.post("/profilepass", vendorController.vendoridlogin);
vendorRoute.get("/fetchspacedata", vendorController.fetchsinglespacedata);
vendorRoute.get("/fetch-vendor-data", vendorController.fetchVendorData);
vendorRoute.get("/fetch-all-vendor-data", vendorController.fetchAllVendorData);
vendorRoute.get("/fetchvisible", vendorController.fetchvisiblevendordata);

vendorRoute.get("/fetch-slot-vendor-data/:id", vendorController.fetchSlotVendorData);
vendorRoute.get("/fetchspace/:spaceid", vendorController.fetchspacedata);
vendorRoute.put(
  "/updatevendor/:vendorId",
  upload.single("image"),
  vendorController.updateVendorData);
vendorRoute.put(
  "/updatespace/:vendorId",
  upload.single("image"),
  vendorController.updatespacedata);
vendorRoute.post("/addExtraDays/:vendorId", vendorController.addExtraDaysToSubscription);
vendorRoute.put("/update-parking-entries-vendor-data/:vendorId", vendorController.updateParkingEntriesVendorData);
vendorRoute.get('/fetchtrial/:vendorId', vendorController.getVendorTrialStatus);
vendorRoute.put("/freetrial/:vendorId", vendorController.updateVendorSubscription);
vendorRoute.get("/all-vendors", vendorController.fetchAllVendorDetails);
vendorRoute.put("/approve/:vendorId", vendorController.updateVendorStatus);
vendorRoute.post('/sucesspay/:vendorId', verifyPaymentResponse.verifyPaymentResponse);

vendorRoute.post('/log/:vendorId', verifyPaymentResponse.logpay);
vendorRoute.post('/usersucesspay/:userid', verifyPaymentResponse.userverifyPaymentResponse);
vendorRoute.post('/userlog/:userid', verifyPaymentResponse.userlogpay);
vendorRoute.get('/fetchpay/:userid', verifyPaymentResponse.getPaymentsUserId);

vendorRoute.get('/fet/:id', chargesController.fetchtestAmount);
vendorRoute.put("/:id/visibility", vendorController.updateVendorVisibility);

vendorRoute.put("/visibility/:id", vendorController.updateVendorVisibilityOnly);

vendorRoute.post("/createkyc", upload.fields([
  { name: "idProofImage", maxCount: 1 },
  { name: "addressProofImage", maxCount: 1 }
]), kycController.createKycData)
vendorRoute.get("/getkyc/:id", kycController.getKycData)
vendorRoute.put(
  "/updatekyc/:vendorId",
  upload.fields([
    { name: "idProofImage", maxCount: 1 },
    { name: "addressProofImage", maxCount: 1 },
  ]),
  kycController.updateKycData
);
vendorRoute.get("/getallkyc", kycController.getallKycData);
vendorRoute.put('/verifykyc/:vendorId', kycController.verifyKycStatus);

vendorRoute.put('/updateplatformfee/:id', vendorController.updateVendorPlatformFee);
vendorRoute.put('/updatecustomerplatformfee/:id', vendorController.updateVendorPlatformFeeForVendor);
vendorRoute.put('/updatevaliditydays/:id', vendorController.updateValidity);
vendorRoute.put('/updatesubscriptionstatus/:id', vendorController.updateSubscriptionStatus);


vendorRoute.post("/createhelpvendor", helpfeedbackController.createVendorHelpSupportRequest);
vendorRoute.get("/gethelpvendor/:vendorid", helpfeedbackController.getVendorHelpSupportRequests);
vendorRoute.post("/sendchat/:helpRequestId", upload.single("image"), helpfeedbackController.sendchat);
vendorRoute.get("/fetchchat/:helpRequestId", helpfeedbackController.fetchchathistory);
vendorRoute.get("/charge/:id", chargesController.fetchC);
vendorRoute.get("/fetchbookcharge/:id/:vehicleType", chargesController.fetchbookamout);
vendorRoute.put('/book/:id/', chargesController.tested);

vendorRoute.get("/gateopen", gateController.openGate);
vendorRoute.get("/gateclose", gateController.closeGate);
vendorRoute.get("/charges/:id/:vehicleType", chargesController.fetchexit);
vendorRoute.get("/run-agenda-job", async (req, res) => {
  try {
    await agenda.now("decrease subscription left");
    res.status(200).json({ message: "Agenda job triggered successfully." });
  } catch (error) {
    res.status(500).json({ error: "Failed to trigger agenda job." });
  }
});

vendorRoute.post("/bankdetails", upload.single("bankpassbookimage"), bankdetailsConroller.createOrUpdateBankDetail);
vendorRoute.get("/getbankdetails/:vendorId", bankdetailsConroller.getBankDetails);

vendorRoute.get("/fetchsubscriptionleft/:vendorId", vendorController.fetchVendorSubscriptionLeft);

vendorRoute.post("/vendorlogout", vendorController.vendorLogoutById);

// Assuming you're using Express router
vendorRoute.get('/getusernotification/:uuid', bookingController.getNotificationsByUser);
vendorRoute.put('/notification/:notificationId', bookingController.clearNotificationById);
vendorRoute.delete('/notifications/vendor/:vendorId', notificationController.deleteAllNotificationsByVendor);
vendorRoute.delete('/clearusernotifications/:uuid', bookingController.clearUserNotifications);

vendorRoute.get("/fetchbookid/:id", bookingController.getBookingByIds);

vendorRoute.post("/addfeestructure", gstcontroler.addGstFee);
vendorRoute.get("/getgstfee", gstcontroler.getAllGstFees);
vendorRoute.put("/updategstfee/:id", gstcontroler.updateGstFee);
vendorRoute.post('/create-order', orderController.createOrder);
vendorRoute.get('/fetchvendorbookingrelease/:vendorId', bookingController.getVendorcBookingDetails);
vendorRoute.put('/updatebookingcont/:vendorId', bookingController.updateVendorBookingsSettlement);
vendorRoute.delete("/delte/:vendorId", vendorController.deleteBookingsByVendorId);
vendorRoute.post("/savereport", reportController.saveReport);
vendorRoute.get("/getreports/:vendorId", reportController.getReportsByVendor);

vendorRoute.get('/fetchsettlement/:vendorId', settlementcontroller.getSettlementsByVendorId);
vendorRoute.get('/settlement/:settlementid', settlementcontroller.getBookingsBySettlementId);


vendorRoute.delete('/deletesettlement/:settlementid', settlementcontroller.deleteSettlement);


vendorRoute.get('/getreturnminutes', vendorController.getReturnMinutes);


vendorRoute.get('/fetchfilter', chargesController.fetchVendorsWithCategorizedCharges);

vendorRoute.get('/get-my-notification/:vendorId', notificationController.getNotificationsByVendor);
vendorRoute.delete('/delete-my-notification/:notificationId', notificationController.deleteNotificationByVendor);




vendorRoute.post("/add-new-accountant/:vendorId", accountantController.addAccountant);
vendorRoute.get("/get-accountants/:vendorId", accountantController.getAccountants);
vendorRoute.put("/edit-accountant/:id", accountantController.editAccountant);
vendorRoute.delete("/delete-accountant/:id", accountantController.deleteAccountant);

// Send & Verify OTP routes for Accountant
vendorRoute.post("/accountant/send-otp", accountantController.sendOtpForAccountant);
vendorRoute.post("/accountant/verify-otp", accountantController.verifyOtpForAccountant);
vendorRoute.get("/fetch-accountant-data", vendorController.fetchAccountantData);



// Subunit mapping endpoints
vendorRoute.post("/subunit/send-otp", accountantController.sendOtpForSubunit);
vendorRoute.post("/subunit/verify-and-map", accountantController.verifyAndAddSubunit);
vendorRoute.get("/subunits/:vendorId", accountantController.getSubunits);
vendorRoute.delete("/subunit/:mainVendorId/:subunitId", accountantController.removeSubunit);


vendorRoute.post("/accountant/login", vendorController.accountantLogin);





// --- Test endpoint to trigger 5-day reminders from Postman ---
vendorRoute.get('/test-subscription-reminders', async (req, res) => {
  try {
    const result = await agenda.triggerFiveDaySubscriptionReminders();
    res.status(200).json({ message: 'Triggered subscription reminders', ...result });
  } catch (e) {
    res.status(500).json({ error: 'Failed triggering reminders', details: e?.message || e });
  }
});

// --- Test endpoint to check KYC status - See which vendors have KYC and which will receive notifications ---
vendorRoute.get('/check-kyc-status', async (req, res) => {
  try {
    const result = await agenda.checkKycStatus();
    res.status(200).json({
      message: 'KYC status check completed. Check console for detailed output.',
      ...result
    });
  } catch (e) {
    res.status(500).json({ error: 'Failed to check KYC status', details: e?.message || e });
  }
});

// --- Test endpoint to check vendor 7-day subscription status - See which vendors will receive 7-day renewal reminders ---
vendorRoute.get('/check-vendor-7day-subscription-status', async (req, res) => {
  try {
    const result = await agenda.checkVendorSevenDaySubscriptionStatus();
    res.status(200).json({
      message: 'Vendor 7-day subscription status check completed. Check console for detailed output.',
      ...result
    });
  } catch (e) {
    res.status(500).json({ error: 'Failed to check vendor 7-day subscription status', details: e?.message || e });
  }
});

module.exports = vendorRoute;
