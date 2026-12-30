const bcrypt = require("bcrypt");
const vendorModel = require("../../models/venderSchema");
const { uploadImage } = require("../../config/cloudinary");
const generateOTP = require("../../utils/generateOTP");
const axios = require('axios');
const Booking = require("../../models/bookingSchema");
const Parkingcharges = require("../../models/chargesSchema");
const qs = require("qs");
const Notification = require("../../models/notificationschema");
const userModel = require("../../models/userModel");
const admin = require("../../config/firebaseAdmin");
const { createAuthLog } = require("../../utils/authLogger");


const vendorForgotPassword = async (req, res) => {
  try {
    const { mobile } = req.body;

    // 1. Basic validation
    if (!mobile) {
      return res.status(400).json({ message: "Mobile number is required" });
    }

    // 2. Clean and validate Indian mobile format
    let cleanedMobile = mobile.replace(/\D/g, '');
    if (cleanedMobile.startsWith("91") && cleanedMobile.length > 10) {
      cleanedMobile = cleanedMobile.slice(2);
    }

    if (!/^[6-9]\d{9}$/.test(cleanedMobile)) {
      return res.status(400).json({ message: "Invalid mobile number format" });
    }

    // 3. Check vendor
    const existVendor = await vendorModel.findOne({ "contacts.mobile": cleanedMobile });
    if (!existVendor) {
      return res.status(404).json({ message: "Vendor not found with the provided mobile number" });
    }

    // 4. Generate OTP and save
    const otp = generateOTP();
    existVendor.otp = otp;
    existVendor.otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 mins
    await existVendor.save();

    // 5. Prepare message
    const rawMessage = `Hi, ${otp} is your One time verification code. Park Smart with ParkMyWheels.`;
    const encodedMessage = encodeURIComponent(rawMessage);

    console.log("🔐 OTP:", otp);
    console.log("📤 SMS Raw Message:", rawMessage);

    // 6. Prepare query parameters
    const smsParams = {
      username: process.env.VISPL_USERNAME || "Vayusutha.trans",
      password: process.env.VISPL_PASSWORD || "pdizP",
      unicode: "false",
      from: process.env.VISPL_SENDER_ID || "PRMYWH",
      to: cleanedMobile,
      text: rawMessage, // pass raw, we'll encode it via qs below
      dltContentId: process.env.VISPL_TEMPLATE_ID || "1007991289098439570",
    };

    // 7. Send SMS using axios with safe encoding
    const smsResponse = await axios.get("https://pgapi.vispl.in/fe/api/v1/send", {
      params: smsParams,
      paramsSerializer: params => qs.stringify(params, { encode: true }),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Node.js)', // mimic browser
      },
    });

    console.log("📩 VISPL SMS API Response:", smsResponse.data);

    const status = smsResponse.data.STATUS || smsResponse.data.status || smsResponse.data.statusCode;
    const isSuccess = status === "SUCCESS" || status === 200 || status === 2000;

    if (!isSuccess) {
      return res.status(500).json({
        message: "Failed to send OTP via SMS",
        visplResponse: smsResponse.data,
      });
    }

    // ✅ Success
    return res.status(200).json({ message: "OTP sent successfully" });

  } catch (err) {
    console.error("❌ Error in vendorForgotPassword:", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const verifyOTP = async (req, res) => {
  try {
    const { mobile, otp } = req.body;

    if (!mobile || !otp) {
      return res.status(400).json({ message: "Mobile number and OTP are required" });
    }

    // Clean mobile number as in forgot password
    let cleanedMobile = mobile.replace(/\D/g, '');
    if (cleanedMobile.startsWith("91") && cleanedMobile.length > 10) {
      cleanedMobile = cleanedMobile.slice(2);
    }

    // Find vendor by mobile
    const vendor = await vendorModel.findOne({ "contacts.mobile": cleanedMobile });

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Check OTP and expiry
    if (
      vendor.otp === otp &&
      vendor.otpExpiresAt &&
      new Date() < new Date(vendor.otpExpiresAt)
    ) {
      // Optionally clear OTP after successful verification
      vendor.otp = null;
      vendor.otpExpiresAt = null;
      await vendor.save();

      return res.status(200).json({
        message: "OTP verified successfully",
        success: true,
      });
    } else {
      return res.status(400).json({
        message: "Invalid or expired OTP",
        success: false,
      });
    }
  } catch (err) {
    console.log("Error in OTP verification:", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const vendorChangePassword = async (req, res) => {
  try {
    console.log("Welcome to user change password");

    const { mobile, password, confirmPassword } = req.body;

    if (password !== confirmPassword) {
      return res.status(400).json({ message: "Passwords do not match" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const vendor = await vendorModel.findOneAndUpdate(
      { "contacts.mobile": mobile },
      { password: hashedPassword },
      { new: true }
    );

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.status(200).json({ message: "Password updated successfully" });
  } catch (err) {
    console.log("Error in vendor change password", err);
    res.status(500).json({ message: "Internal server error" });
  }
};


const vendorSignup = async (req, res) => {
  try {
    console.log("req.body", req.body);
    const {
      vendorName,
      contacts,
      latitude,
      longitude,
      address,
      landmark,
      password,
      parkingEntries
    } = req.body;

    let parsedContacts;
    try {
      parsedContacts = typeof contacts === 'string' ? JSON.parse(contacts) : contacts;
    } catch (error) {
      return res.status(400).json({ message: "Invalid format for contacts" });
    }

    const existUser = await vendorModel.findOne({ "contacts.mobile": parsedContacts[0].mobile });
    if (existUser) {
      return res.status(400).json({ message: "User with this contact number already exists." });
    }

    const imageFile = req.file;
    let uploadedImageUrl;

    if (imageFile) {
      uploadedImageUrl = await uploadImage(imageFile.buffer, "image");
    }

    if (!vendorName || !address || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    let parsedParkingEntries;
    try {
      parsedParkingEntries = typeof parkingEntries === 'string' ? JSON.parse(parkingEntries) : parkingEntries;
    } catch (error) {
      return res.status(400).json({ message: "Invalid format for parkingEntries" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Define default 24-hour business hours for all days
    const defaultBusinessHours = [
      { day: 'Monday', openTime: '00:00', closeTime: '23:59', is24Hours: true, isClosed: false },
      { day: 'Tuesday', openTime: '00:00', closeTime: '23:59', is24Hours: true, isClosed: false },
      { day: 'Wednesday', openTime: '00:00', closeTime: '23:59', is24Hours: true, isClosed: false },
      { day: 'Thursday', openTime: '00:00', closeTime: '23:59', is24Hours: true, isClosed: false },
      { day: 'Friday', openTime: '00:00', closeTime: '23:59', is24Hours: true, isClosed: false },
      { day: 'Saturday', openTime: '00:00', closeTime: '23:59', is24Hours: true, isClosed: false },
      { day: 'Sunday', openTime: '00:00', closeTime: '23:59', is24Hours: true, isClosed: false }
    ];

    const newVendor = new vendorModel({
      vendorName,
      contacts: parsedContacts,
      latitude,
      longitude,
      landMark: landmark,
      parkingEntries: parsedParkingEntries,
      address,
      subscription: "false",
      subscriptionleft: 0,
      subscriptionenddate: "",
      password: hashedPassword,
      status: "pending",
      platformfee: "",
      newuser: "false",
      visibility: false,
      businessHours: defaultBusinessHours, // Add default 24-hour business hours
      image: uploadedImageUrl || "",
    });

    await newVendor.save();

    newVendor.vendorId = newVendor._id.toString();
    await newVendor.save();

    return res.status(201).json({
      message: "Vendor registered successfully",
      vendorDetails: {
        vendorId: newVendor.vendorId,
        vendorName: newVendor.vendorName,
        contacts: newVendor.contacts,
        latitude: newVendor.latitude,
        longitude: newVendor.longitude,
        landmark: newVendor.landMark,
        address: newVendor.address,
        newuser: newVendor.newuser,
        image: newVendor.image,
        subscription: newVendor.subscription,
        subscriptionleft: newVendor.subscriptionleft,
        subscriptionenddate: newVendor.subscriptionenddate,
        businessHours: newVendor.businessHours, // Include business hours in response
      },
    });
  } catch (err) {
    console.error("Error in vendor signup", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};
const myspacereg = async (req, res) => {
  try {
    console.log("Received request body:", JSON.stringify(req.body, null, 2));

    const { vendorName, spaceid, latitude, longitude, address, landmark, password, parkingEntries } = req.body;

    if (!vendorName || !latitude || !longitude || !address || !spaceid) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    let parsedParkingEntries = [];
    if (parkingEntries) {
      try {
        parsedParkingEntries = typeof parkingEntries === "string" ? JSON.parse(parkingEntries) : parkingEntries;
      } catch (error) {
        return res.status(400).json({ message: "Invalid format for parkingEntries" });
      }
    }

    let uploadedImageUrl = "";
    if (req.file) {
      try {
        uploadedImageUrl = await uploadImage(req.file.buffer, "image");
      } catch (imageError) {
        console.error("Image upload failed:", imageError);
        return res.status(500).json({ message: "Image upload failed" });
      }
    }

    // ✅ Define default 24-hour business hours for all days
    const defaultBusinessHours = [
      { day: "Monday", openTime: "00:00", closeTime: "23:59", is24Hours: true, isClosed: false },
      { day: "Tuesday", openTime: "00:00", closeTime: "23:59", is24Hours: true, isClosed: false },
      { day: "Wednesday", openTime: "00:00", closeTime: "23:59", is24Hours: true, isClosed: false },
      { day: "Thursday", openTime: "00:00", closeTime: "23:59", is24Hours: true, isClosed: false },
      { day: "Friday", openTime: "00:00", closeTime: "23:59", is24Hours: true, isClosed: false },
      { day: "Saturday", openTime: "00:00", closeTime: "23:59", is24Hours: true, isClosed: false },
      { day: "Sunday", openTime: "00:00", closeTime: "23:59", is24Hours: true, isClosed: false },
    ];

    const newVendor = new vendorModel({
      vendorName,
      spaceid,
      latitude,
      longitude,
      landMark: landmark,
      parkingEntries: parsedParkingEntries,
      address,
      subscription: false,
      subscriptionleft: 0,
      subscriptionenddate: "",
      status: "pending",
      visibility: false,
      password: password || " ",
      image: uploadedImageUrl,
      businessHours: defaultBusinessHours, // ✅ add business hours
    });

    // ✅ First Save (Mongoose will generate _id)
    await newVendor.save();

    // ✅ Assign vendorId after the first save
    newVendor.vendorId = newVendor._id.toString();

    // ✅ Save again to persist vendorId
    await newVendor.save();

    console.log("Space Created successfully");

    return res.status(201).json({
      message: "New Space registered successfully",
      vendorDetails: newVendor,
      vendorId: newVendor.vendorId, // ✅ Return vendorId
    });

  } catch (err) {
    console.error("Error in vendor signup:", err.message);
    return res.status(500).json({ message: "Internal server error", error: err.message });
  }
};



const fetchsinglespacedata = async (req, res) => {
  try {
    console.log("Welcome to fetch vendor data");

    const { vendorId } = req.query;
    console.log("Welcome to fetch vendor data", vendorId);
    // Check if the ID is provided
    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    const vendorData = await vendorModel.findOne({ vendorId: vendorId }); // Corrected the variable usage

    if (!vendorData) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    return res.status(200).json({
      message: "Vendor data fetched successfully",
      data: vendorData,
    });
  } catch (err) {
    console.error("Error fetching vendor details:", err);
    return res.status(500).json({ message: "Server error" });
  }
};



const updateVendorSubscription = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { subscription, trial } = req.body;

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Update only if provided
    if (typeof subscription !== "undefined") {
      vendor.subscription = subscription === "true" || subscription === true;
    }

    if (typeof trial !== "undefined") {
      vendor.trial = trial === "true" || trial === true;
    }

    await vendor.save();

    return res.status(200).json({
      message: "Vendor subscription updated successfully",
      vendorDetails: {
        vendorId: vendor._id,
        vendorName: vendor.vendorName,
        subscription: vendor.subscription,
        subscriptionenddate: vendor.subscriptionenddate,
        trial: vendor.trial,
      },
    });
  } catch (err) {
    console.error("Error updating vendor subscription", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};



const getVendorTrialStatus = async (req, res) => {
  try {
    const { vendorId } = req.params;

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    return res.status(200).json({
      vendorId: vendor._id,
      vendorName: vendor.vendorName,
      trial: vendor.trial, // "true" means trial is completed, "false" means still in trial

    });
  } catch (err) {
    console.error("Error fetching vendor trial status", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const addExtraDaysToSubscription = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { extraDays } = req.body; // Number of extra days to add

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    if (!extraDays || isNaN(extraDays)) {
      return res.status(400).json({ message: "Valid number of extra days is required" });
    }

    let vendor = await vendorModel.findOne({ vendorId });
    if (!vendor && mongoose.Types.ObjectId.isValid(vendorId)) {
      vendor = await vendorModel.findById(vendorId);
    }
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Determine the base date from which to add extra days:
    // If vendor has an existing subscriptionenddate that is STILL ACTIVE (today or in the future),
    // extend from that future date.
    // If the subscription is missing or ALREADY EXPIRED (in the past), start fresh from today!
    let baseDate = new Date(today);

    if (vendor.subscriptionenddate) {
      const existingEndDate = new Date(vendor.subscriptionenddate);
      existingEndDate.setHours(23, 59, 59, 999);
      if (!isNaN(existingEndDate.getTime()) && existingEndDate >= today) {
        baseDate = new Date(vendor.subscriptionenddate);
      }
    }

    const subscriptionEndDate = new Date(baseDate);
    subscriptionEndDate.setDate(subscriptionEndDate.getDate() + parseInt(extraDays, 10));

    vendor.subscriptionenddate = subscriptionEndDate.toISOString().split('T')[0];

    // Calculate actual days left from today to the new subscription end date
    const diffTime = subscriptionEndDate.getTime() - today.getTime();
    const daysFromToday = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    vendor.subscriptionleft = Math.max(parseInt(extraDays, 10), daysFromToday);

    // ✅ Set subscription to true
    vendor.subscription = "true";

    await vendor.save();

    return res.status(200).json({
      message: "Extra days added to vendor subscription successfully",
      vendorDetails: {
        vendorId: vendor._id,
        vendorName: vendor.vendorName,
        subscriptionleft: vendor.subscriptionleft,
        subscriptionenddate: vendor.subscriptionenddate,
        subscription: vendor.subscription,
      },
    });
  } catch (err) {
    console.error("Error adding extra days to vendor subscription", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const vendorLogin = async (req, res) => {
  try {
    console.log("🔹 Vendor/Accountant Login API hit");
    console.log("➡️ Request body:", req.body);

    const { mobile, password, fcmToken, loginType, accessType } = req.body;

    // 1️⃣ Validate required fields
    if (!mobile || !password) {
      console.log("❌ Missing mobile or password");
      return res.status(400).json({
        success: false,
        message: "Mobile number and password are required",
      });
    }

    console.log("✅ Mobile & password received:", mobile);

    let vendor = null;
    let accountant = null;
    let isAccountant = false;

    // Clean mobile number
    let cleanedMobile = mobile.replace(/\D/g, '');
    if (cleanedMobile.startsWith("91") && cleanedMobile.length > 10) {
      cleanedMobile = cleanedMobile.slice(2);
    }

    if (loginType === "accountant") {
      // Look up in Accountant collection only
      const AccountantCollection = require("../../models/accountantSchema");
      accountant = await AccountantCollection.findOne({ mobile: cleanedMobile });

      if (!accountant) {
        console.log("❌ Accountant not found for mobile:", cleanedMobile);
        return res.status(404).json({
          success: false,
          message: "Accountant not found with this mobile number",
        });
      }

      vendor = await vendorModel.findById(accountant.vendorId);
      if (!vendor) {
        console.log("❌ Parent vendor not found for accountant's vendorId:", accountant.vendorId);
        return res.status(404).json({
          success: false,
          message: "Parent vendor not found for this accountant",
        });
      }
      isAccountant = true;
    } else if (loginType === "vendor") {
      // Look up in Vendor model only
      vendor = await vendorModel.findOne({
        "contacts.mobile": mobile,
      });

      if (!vendor) {
        console.log("❌ Vendor not found for mobile:", mobile);
        return res.status(404).json({
          success: false,
          message: "Vendor not found with this mobile number",
        });
      }
    } else {
      // Backward compatibility: try finding vendor first, then accountant
      vendor = await vendorModel.findOne({
        "contacts.mobile": mobile,
      });

      if (!vendor) {
        console.log("🔍 Vendor not found. Searching accountant with mobile:", mobile);
        const AccountantCollection = require("../../models/accountantSchema");
        accountant = await AccountantCollection.findOne({ mobile: cleanedMobile });

        if (accountant) {
          vendor = await vendorModel.findById(accountant.vendorId);
          if (!vendor) {
            console.log("❌ Parent vendor not found for accountant:", accountant.vendorId);
            return res.status(404).json({
              success: false,
              message: "Parent vendor not found for this accountant",
            });
          }
          isAccountant = true;
        } else {
          console.log("❌ Neither Vendor nor Accountant found for mobile:", mobile);
          await createAuthLog({
            req,
            user: { emailid: mobile, name: "Unknown" },
            userType: "UNKNOWN",
            action: "LOGIN_FAILED",
            status: "FAILED",
            reason: "User not found with this mobile number",
          });
          return res.status(404).json({
            success: false,
            message: "User not found with this mobile number",
          });
        }
      }
    }

    // login lock for vendor
    // if (vendor.status !== "approved") {
    //   console.log("❌ Vendor account is not approved yet:", vendor._id);
    //   await createAuthLog({
    //     req,
    //     user: isAccountant ? accountant : vendor,
    //     userType: accessType ? accessType : (isAccountant ? "ACCOUNTANT" : "VENDOR"),
    //     action: "LOGIN_FAILED",
    //     status: "FAILED",
    //     reason: "Vendor account not approved",
    //   });
    //   return res.status(403).json({
    //     success: false,
    //     message: "Your account is under review and has not been approved yet. Please wait for admin approval.",
    //   });
    // }

    if (isAccountant) {
      if (accountant.status === "inactive") {
        console.log("❌ Accountant account is inactive:", accountant._id);
        return res.status(403).json({
          success: false,
          message: "Your accountant account is inactive. Please contact the vendor.",
        });
      }
    }

    // 4️⃣ Check password
    console.log("🔐 Checking password...");
    const isPasswordValid = await bcrypt.compare(
      password,
      isAccountant ? accountant.password : vendor.password
    );

    console.log("🔐 Password match result:", isPasswordValid);
    if (!isPasswordValid) {
      console.log("❌ Incorrect password");
      await createAuthLog({
        req,
        user: isAccountant ? accountant : vendor,
        userType: accessType ? accessType : (isAccountant ? "ACCOUNTANT" : "VENDOR"),
        action: accessType ? "ACCESS_DENIED" : "LOGIN_FAILED",
        status: "FAILED",
        reason: "Incorrect password",
      });
      return res.status(401).json({
        success: false,
        message: "Incorrect password",
      });
    }

    // 5️⃣ Save FCM token if provided (optional)
    if (fcmToken) {
      console.log("📱 FCM token received:", fcmToken);
      if (!vendor.fcmTokens) {
        vendor.fcmTokens = [];
      }
      if (!vendor.fcmTokens.includes(fcmToken)) {
        vendor.fcmTokens.push(fcmToken);
        await vendor.save();
      }
    }

    // 6️⃣ Successful login response
    console.log("✅ Login successful. Role:", isAccountant ? "accountant" : "vendor");

    await createAuthLog({
      req,
      user: isAccountant ? accountant : vendor,
      userType: accessType ? accessType : (isAccountant ? "ACCOUNTANT" : "VENDOR"),
      action: accessType ? "ACCESS_VERIFIED" : "LOGIN",
      status: "SUCCESS",
    });

    return res.status(200).json({
      success: true,
      message: "Login successful",
      vendorId: vendor._id,
      vendorName: vendor.vendorName || "",
      contacts: vendor.contacts || [],
      latitude: vendor.latitude || "",
      longitude: vendor.longitude || "",
      address: vendor.address || "",
      newuser: vendor.newuser || "false",
      role: isAccountant ? "accountant" : "vendor",
      accountName: isAccountant ? accountant.accountName : undefined,
      accountantId: isAccountant ? accountant._id : undefined,
      image: vendor.image || "",
      parkingEntries: vendor.parkingEntries || [],
    });

  } catch (error) {
    console.error("🔥 Error in login controller:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};











const accountantLogin = async (req, res) => {
  try {
    console.log("🔹 Accountant Login API hit");
    console.log("➡️ Request body:", req.body);

    const { mobile, password, fcmToken, accessType } = req.body;

    // 1️⃣ Validate required fields
    if (!mobile || !password) {
      console.log("❌ Missing mobile or password");
      return res.status(400).json({
        success: false,
        message: "Mobile number and password are required",
      });
    }

    console.log("✅ Mobile & password received:", mobile);

    // Clean mobile number (strips non-digits, slices '91' if length > 10)
    let cleanedMobile = mobile.replace(/\D/g, '');
    if (cleanedMobile.startsWith("91") && cleanedMobile.length > 10) {
      cleanedMobile = cleanedMobile.slice(2);
    }

    // 2️⃣ Find accountant by mobile number
    console.log("🔍 Searching accountant with mobile:", cleanedMobile);
    const AccountantCollection = require("../../models/accountantSchema");
    const accountant = await AccountantCollection.findOne({ mobile: cleanedMobile });

    if (!accountant) {
      console.log("❌ Accountant not found for mobile:", cleanedMobile);
      await createAuthLog({
        req,
        user: { name: "Unknown Accountant", mobile: cleanedMobile },
        userType: "ACCOUNTANT",
        action: "LOGIN_FAILED",
        status: "FAILED",
        reason: "Accountant account not found with this mobile number",
      });
      return res.status(404).json({
        success: false,
        message: "Accountant account not found with this mobile number",
      });
    }

    console.log("✅ Accountant found:", accountant._id);

    // Check status
    if (accountant.status === "inactive") {
      console.log("❌ Accountant account is inactive:", accountant._id);
      return res.status(403).json({
        success: false,
        message: "Your accountant account is inactive. Please contact the vendor.",
      });
    }

    // 3️⃣ Fetch the parent vendor details using the accountant's vendorId reference
    const vendor = await vendorModel.findById(accountant.vendorId);
    if (!vendor) {
      console.log("❌ Parent vendor not found for accountant:", accountant.vendorId);
      return res.status(404).json({
        success: false,
        message: "Parent vendor not found for this accountant",
      });
    }

    console.log("✅ Parent vendor found:", vendor._id);

    // 4️⃣ Check password
    console.log("🔐 Checking password...");
    const isPasswordValid = await bcrypt.compare(password, accountant.password);
    console.log("🔐 Password match result:", isPasswordValid);

    if (!isPasswordValid) {
      console.log("❌ Incorrect password for accountant:", accountant._id);
      await createAuthLog({
        req,
        user: accountant,
        userType: accessType ? accessType : "ACCOUNTANT",
        action: accessType ? "ACCESS_DENIED" : "LOGIN_FAILED",
        status: "FAILED",
        reason: "Incorrect password",
      });
      return res.status(401).json({
        success: false,
        message: "Incorrect password",
      });
    }

    // 5️⃣ Save FCM token if provided (optional)
    if (fcmToken) {
      console.log("📱 FCM token received:", fcmToken);
      if (!vendor.fcmTokens) {
        vendor.fcmTokens = [];
      }
      if (!vendor.fcmTokens.includes(fcmToken)) {
        vendor.fcmTokens.push(fcmToken);
        await vendor.save();
      }
    }

    // 6️⃣ Successful login response
    console.log("✅ Accountant login successful.");

    await createAuthLog({
      req,
      user: accountant,
      userType: accessType ? accessType : "ACCOUNTANT",
      action: accessType ? "ACCESS_VERIFIED" : "LOGIN",
      status: "SUCCESS",
    });

    return res.status(200).json({
      success: true,
      message: "Login successful",
      vendorId: vendor._id,
      vendorName: vendor.vendorName || "",
      contacts: vendor.contacts || [],
      latitude: vendor.latitude || "",
      longitude: vendor.longitude || "",
      address: vendor.address || "",
      newuser: vendor.newuser || "false",
      role: "accountant",
      accountName: accountant.accountName,
      accountantId: accountant._id,
      image: vendor.image || "",
      parkingEntries: vendor.parkingEntries || [],
    });

  } catch (error) {
    console.error("🔥 Error in accountant login:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};







// const vendorLogin = async (req, res) => {
//   try {
//     console.log("🔹 Vendor Login API hit");
//     console.log("➡️ Request body:", req.body);

//     const { mobile, password, fcmToken } = req.body;

//     // 1️⃣ Validate required fields
//     if (!mobile || !password) {
//       console.log("❌ Missing mobile or password");
//       return res.status(400).json({
//         success: false,
//         message: "Mobile number and password are required",
//       });
//     }

//     console.log("✅ Mobile & password received:", mobile);

//     // 2️⃣ Find vendor by mobile number
//     console.log("🔍 Searching vendor with mobile:", mobile);

//     let vendor = await vendorModel.findOne({
//       "contacts.mobile": mobile,
//     });

//     let isAccountant = false;
//     let accountant = null;

//     // 3️⃣ If vendor is NOT found, check the accountant collection
//     if (!vendor) {
//       console.log("🔍 Vendor not found. Searching accountant with mobile:", mobile);

//       // Clean mobile format for accountant lookup (strips non-digits, slices '91' if length > 10)
//       let cleanedMobileForAccountant = mobile.replace(/\D/g, '');
//       if (cleanedMobileForAccountant.startsWith("91") && cleanedMobileForAccountant.length > 10) {
//         cleanedMobileForAccountant = cleanedMobileForAccountant.slice(2);
//       }

//       // Dynamically require the accountant model
//       const AccountantCollection = require("../../models/accountantSchema");

//       accountant = await AccountantCollection.findOne({
//         mobile: cleanedMobileForAccountant,
//       });

//       if (!accountant) {
//         console.log("❌ Neither Vendor nor Accountant found for mobile:", mobile);
//         return res.status(404).json({
//           success: false,
//           message: "Vendor not found",
//         });
//       }

//       console.log("✅ Accountant found:", accountant._id);

//       // Fetch the parent vendor details using the accountant's vendorId reference
//       vendor = await vendorModel.findById(accountant.vendorId);
//       if (!vendor) {
//         console.log("❌ Parent vendor not found for accountant:", accountant.vendorId);
//         return res.status(404).json({
//           success: false,
//           message: "Parent vendor not found for this accountant",
//         });
//       }

//       isAccountant = true;
//     }

//     console.log("✅ Vendor/Parent-Vendor found:", vendor._id);

//     // 4️⃣ Check password
//     console.log("🔐 Checking password...");

//     const isPasswordValid = await bcrypt.compare(
//       password,
//       isAccountant ? accountant.password : vendor.password
//     );

//     console.log("🔐 Password match result:", isPasswordValid);

//     if (!isPasswordValid) {
//       console.log("❌ Incorrect password for:", isAccountant ? accountant._id : vendor._id);
//       return res.status(401).json({
//         success: false,
//         message: "Incorrect password",
//       });
//     }

//     // 5️⃣ Save FCM token if provided (optional)
//     if (fcmToken) {
//       console.log("📱 FCM token received:", fcmToken);

//       if (!vendor.fcmTokens) {
//         console.log("ℹ️ fcmTokens array not found, initializing");
//         vendor.fcmTokens = [];
//       }

//       if (!vendor.fcmTokens.includes(fcmToken)) {
//         console.log("➕ Adding new FCM token");
//         vendor.fcmTokens.push(fcmToken);
//         await vendor.save();
//       } else {
//         console.log("ℹ️ FCM token already exists");
//       }
//     } else {
//       console.log("ℹ️ No FCM token provided");
//     }

//     // 6️⃣ Successful login response (with safe fallbacks)
//     console.log("✅ Login successful. Vendor ID returned:", vendor._id);

//     return res.status(200).json({
//       success: true,
//       message: "Login successful",
//       vendorId: vendor._id,
//       vendorName: vendor.vendorName || "",
//       contacts: vendor.contacts || [],
//       latitude: vendor.latitude || "",
//       longitude: vendor.longitude || "",
//       address: vendor.address || "",
//       newuser: vendor.newuser || "false",
//       role: isAccountant ? "accountant" : "vendor",
//       accountName: isAccountant ? accountant.accountName : undefined,
//       accountantId: isAccountant ? accountant._id : undefined,
//     });
//   } catch (error) {
//     console.error("🔥 Error in vendor login:", error);
//     return res.status(500).json({
//       success: false,
//       message: "Internal server error",
//     });
//   }
// };



const updateVendor = async (req, res) => {
  try {
    const { vendorId } = req.body; // Assuming vendorId is sent in the request body

    // Validate vendorId
    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    // Find the vendor by vendorId and update newuser to "true"
    const updatedVendor = await vendorModel.findOneAndUpdate(
      { vendorId }, // Query to find the vendor
      { newuser: "true" }, // Update the newuser field
      { new: true, runValidators: true } // Options: return updated document, run schema validators
    );

    // Check if vendor exists
    if (!updatedVendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    return res.status(200).json({
      message: "Vendor updated successfully",
      vendorDetails: {
        vendorId: updatedVendor.vendorId,
        vendorName: updatedVendor.vendorName,
        contacts: updatedVendor.contacts,
        latitude: updatedVendor.latitude,
        longitude: updatedVendor.longitude,
        landMark: updatedVendor.landMark,
        address: updatedVendor.address,
        image: updatedVendor.image,
        subscription: updatedVendor.subscription,
        subscriptionleft: updatedVendor.subscriptionleft,
        subscriptionenddate: updatedVendor.subscriptionenddate,
        businessHours: updatedVendor.businessHours,
        newuser: updatedVendor.newuser, // Include updated newuser field
      },
    });
  } catch (err) {
    console.error("Error in vendor update", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};



const fetchVendorData = async (req, res) => {
  try {
    console.log("Welcome to fetch vendor data");

    const { id } = req.query;
    const vendorData = await vendorModel.findOne({ _id: id }, { password: 0 });

    if (!vendorData) {
      return res.status(404).json({ message: "Vendor not found" });
    }


    return res.status(200).json({
      message: "Vendor data fetched successfully",
      data: vendorData
    });
  } catch (err) {
    console.log("Error in fetching the vendor details", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
};

const fetchAccountantData = async (req, res) => {
  try {
    console.log("Welcome to fetch accountant data");

    const { id } = req.query;
    if (!id) {
      return res.status(400).json({ message: "Accountant ID is required" });
    }

    const AccountantCollection = require("../../models/accountantSchema");
    const accountantData = await AccountantCollection.findById(id).populate("vendorId", "-password");

    if (!accountantData) {
      return res.status(404).json({ message: "Accountant not found" });
    }

    return res.status(200).json({
      message: "Accountant data fetched successfully",
      data: {
        id: accountantData._id,
        accountName: accountantData.accountName,
        mobile: accountantData.mobile,
        role: accountantData.role,
        status: accountantData.status,
        vendor: accountantData.vendorId
      }
    });
  } catch (err) {
    console.log("Error in fetching the accountant details", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
};
const fetchspacedata = async (req, res) => {
  try {
    console.log("✅ Fetch vendor data API called");
    console.log("📥 Request Params:", req.params);

    let { spaceid } = req.params;

    if (!spaceid || typeof spaceid !== "string") {
      console.log("❌ Invalid space ID:", spaceid);
      return res.status(400).json({ message: "Valid space ID is required" });
    }

    spaceid = spaceid.trim();
    console.log("🔍 Searching for space ID:", spaceid);

    // Fetch vendors by space ID (case-insensitive)
    const vendorData = await vendorModel.find({ spaceid: new RegExp("^" + spaceid + "$", "i") });

    if (!vendorData.length) {
      console.log("❌ No vendors found for space ID:", spaceid);
      return res.status(404).json({ message: `No vendors found with space ID: ${spaceid}` });
    }

    console.log(`✅ Found ${vendorData.length} vendors`);

    // Fetch vendor subscription details if needed
    const vendorSubscriptionData = await vendorModel.findOne({ spaceid });

    if (!vendorSubscriptionData) {
      return res.status(404).json({ message: "Vendor subscription data not found" });
    }

    return res.status(200).json({
      message: "Vendor data fetched successfully",
      data: vendorData,
    });

  } catch (err) {
    console.error("🚨 Error fetching vendor details:", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
};


const updatespacedata = async (req, res) => {
  try {
    const { vendorId } = req.params; // Change from spaceid to vendorId
    const { vendorName, latitude, longitude, address, landmark, parkingEntries } = req.body;
    console.log("vendorId:", vendorId);

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    // Ensure vendorId is treated as an ObjectId if stored as one
    const existingVendor = await vendorModel.findOne({ vendorId: String(vendorId) });
    console.log("Existing Vendor:", existingVendor);

    if (!existingVendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const updateData = {
      vendorName: vendorName ?? existingVendor.vendorName,
      latitude: latitude ?? existingVendor.latitude,
      longitude: longitude ?? existingVendor.longitude,
      address: address ?? existingVendor.address,
      landMark: landmark ?? existingVendor.landMark,
      parkingEntries: Array.isArray(parkingEntries)
        ? [...existingVendor.parkingEntries, ...parkingEntries]
        : existingVendor.parkingEntries,
    };

    // Handle image upload if file exists
    if (req.file) {
      try {
        const uploadedImageUrl = await uploadImage(req.file.buffer, "vendor_images");
        updateData.image = uploadedImageUrl;
      } catch (error) {
        console.error("Image upload failed:", error);
        return res.status(500).json({ message: "Image upload failed", error: error.message });
      }
    }

    // Update vendor using vendorId instead of spaceid
    const updatedVendor = await vendorModel.findOneAndUpdate(
      { vendorId: String(vendorId) }, // Match by vendorId
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!updatedVendor) {
      return res.status(500).json({ message: "Failed to update space details" });
    }

    return res.status(200).json({
      message: "Space data updated successfully",
      vendorDetails: updatedVendor,
    });

  } catch (err) {
    console.error("Error in updating vendor data:", err);
    return res.status(500).json({ message: "Internal server error", error: err.message });
  }
};

const fetchSlotVendorData = async (req, res) => {
  try {
    console.log("Welcome to fetch vendor data");

    const { id } = req.params;
    console.log("Vendor ID:", id);

    const vendorData = await vendorModel.findOne({ _id: id }, { parkingEntries: 1 });

    if (!vendorData) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const parkingEntries = vendorData.parkingEntries.reduce((acc, entry) => {
      const type = entry.type.trim();
      acc[type] = parseInt(entry.count) || 0;
      return acc;
    }, {});

    console.log("Processed Parking Entries:", parkingEntries);

    return res.status(200).json({
      totalCount: Object.values(parkingEntries).reduce((acc, count) => acc + count, 0),
      Cars: parkingEntries["Cars"] || 0,
      Bikes: parkingEntries["Bikes"] || 0,
      Others: parkingEntries["Others"] || 0
    });
  } catch (err) {
    console.log("Error in fetching the vendor details", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
};


const fetchAllVendorData = async (req, res) => {
  try {
    // Fetch only vendors with status 'approved' and exclude the password field
    const vendorData = await vendorModel.find({ status: 'approved' }, { password: 0 });

    if (vendorData.length === 0) {
      return res.status(404).json({ message: "No approved vendors found" });
    }

    return res.status(200).json({
      message: "All approved vendor data fetched successfully",
      data: vendorData
    });
  } catch (err) {
    console.log("Error in fetching all approved vendors", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
};


const updateVendorData = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { vendorName, contacts, latitude, longitude, address, landmark, parkingEntries, upiId } = req.body;

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    const existingVendor = await vendorModel.findById(vendorId);
    if (!existingVendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const updateData = {
      vendorName: vendorName || existingVendor.vendorName,
      latitude: latitude || existingVendor.latitude,
      longitude: longitude || existingVendor.longitude,
      address: address || existingVendor.address,
      landMark: landmark || existingVendor.landMark,
      contacts: Array.isArray(contacts) ? contacts : existingVendor.contacts,
      parkingEntries: Array.isArray(parkingEntries) ? parkingEntries : existingVendor.parkingEntries,
      upiId: typeof upiId === "string" ? upiId : existingVendor.upiId,
    };

    let uploadedImageUrl;
    if (req.file) {
      uploadedImageUrl = await uploadImage(req.file.buffer, "vendor_images");
      updateData.image = uploadedImageUrl;
    } else {
      console.log("No file received in the request");
    }

    const updatedVendor = await vendorModel.findByIdAndUpdate(
      vendorId,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!updatedVendor) {
      return res.status(404).json({ message: "Failed to update vendor" });
    }

    return res.status(200).json({
      message: "Vendor data updated successfully",
      vendorDetails: updatedVendor,
    });

  } catch (err) {
    console.error("Error in updating vendor data:", err);
    return res.status(500).json({ message: "Internal server error", error: err.message });
  }
};


const updateParkingEntriesVendorData = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { parkingEntries } = req.body;

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    if (!Array.isArray(parkingEntries)) {
      return res.status(400).json({ message: "Invalid parkingEntries format. It must be an array." });
    }

    const updatedVendor = await vendorModel.findByIdAndUpdate(
      vendorId,
      { $set: { parkingEntries } },
      { new: true, projection: { parkingEntries: 1, _id: 0 } }
    );

    if (!updatedVendor) {
      return res.status(404).json({ message: "Failed to update vendor" });
    }

    return res.status(200).json(updatedVendor);

  } catch (err) {
    console.error("Error in updating parking entries:", err);
    return res.status(500).json({ message: "Internal server error", error: err.message });
  }
};

const fetchVendorSubscription = async (req, res) => {
  try {
    const { vendorId } = req.params; // Get vendorId from the request parameters

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required." });
    }

    // Find vendor by vendorId or _id
    let vendor = await vendorModel.findOne({ vendorId });
    if (!vendor && mongoose.Types.ObjectId.isValid(vendorId)) {
      vendor = await vendorModel.findById(vendorId);
    }

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found." });
    }

    let isSubscriptionActive =
      (vendor.subscription === "true" || vendor.subscription === true) &&
      parseInt(vendor.subscriptionleft || 0, 10) > 0;

    if (isSubscriptionActive && vendor.subscriptionenddate) {
      const endDate = new Date(vendor.subscriptionenddate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      endDate.setHours(23, 59, 59, 999);
      if (!isNaN(endDate.getTime()) && endDate < today) {
        isSubscriptionActive = false;
      }
    }

    // Also check trial if not subscribed
    if (!isSubscriptionActive && vendor.trialstartdate && vendor.trial === "false") {
      const trialStart = new Date(vendor.trialstartdate);
      const diffDays = Math.floor((new Date() - trialStart) / (1000 * 60 * 60 * 24));
      if (diffDays < 30) {
        isSubscriptionActive = true;
      }
    }

    // Auto-heal: If subscription was "true" in DB but actually expired, sync DB record to "false"
    if ((vendor.subscription === "true" || vendor.subscription === true) && !isSubscriptionActive) {
      vendor.subscription = "false";
      vendor.subscriptionleft = 0;
      await vendor.save();
    }

    // Respond with vendor details and subscription status
    return res.status(200).json({
      message: "Vendor found.",
      vendor: {
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        subscription: isSubscriptionActive ? "true" : "false",
        subscriptionleft: isSubscriptionActive ? (vendor.subscriptionleft || 0) : 0,
        subscriptionenddate: vendor.subscriptionenddate,
      },
    });
  } catch (err) {
    console.error("Error in fetching vendor subscription", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const fetchVendorSubscriptionLeft = async (req, res) => {
  try {
    const { vendorId } = req.params;

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required." });
    }

    let vendor = await vendorModel.findOne({ vendorId });
    if (!vendor && mongoose.Types.ObjectId.isValid(vendorId)) {
      vendor = await vendorModel.findById(vendorId);
    }

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found." });
    }

    let isSubscriptionActive =
      (vendor.subscription === "true" || vendor.subscription === true) &&
      parseInt(vendor.subscriptionleft || 0, 10) > 0;

    if (isSubscriptionActive && vendor.subscriptionenddate) {
      const endDate = new Date(vendor.subscriptionenddate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      endDate.setHours(23, 59, 59, 999);
      if (!isNaN(endDate.getTime()) && endDate < today) {
        isSubscriptionActive = false;
      }
    }

    const daysLeft = isSubscriptionActive ? parseInt(vendor.subscriptionleft || 0, 10) : 0;

    return res.status(200).json({
      subscriptionleft: daysLeft,
      subscription: isSubscriptionActive ? "true" : "false",
    });
  } catch (err) {
    console.error("Error in fetching vendor subscriptionleft", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const fetchAllVendorDetails = async (req, res) => {
  try {
    console.log("Fetching all vendor details");
    const allVendors = await vendorModel.find({}, { password: 0 });

    if (!allVendors || allVendors.length === 0) {
      return res.status(404).json({
        message: "No vendors found in the database"
      });
    }
    return res.status(200).json({
      message: "All vendor details fetched successfully",
      count: allVendors.length,
      data: allVendors
    });
  } catch (err) {
    console.error("Error fetching all vendor details:", err);
    return res.status(500).json({
      message: "Internal server error",
      error: err.message
    });
  }
};

const updateVendorStatus = async (req, res) => {
  try {
    const { vendorId } = req.params;

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const wasApproved = vendor.status === "approved";
    vendor.status = "approved";
    await vendor.save();

    // If vendor is being approved and visibility is true, send notifications to all users
    if (!wasApproved && vendor.visibility === true) {
      await sendNewLocationNotificationToAllUsers(vendor);
    }

    return res.status(200).json({
      message: "Vendor status updated to approved",
      vendorDetails: {
        vendorId: vendor.vendorId,
        status: vendor.status,
      },
    });
  } catch (error) {
    console.error("Error updating vendor status", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const fetchhours = async (req, res) => {
  try {
    const vendorId = req.params.vendorId; // use params, not query
    console.log("Received vendorId:", vendorId);

    const vendor = await vendorModel.findOne({ vendorId });

    if (!vendor) {
      console.error("Vendor not found with vendorId:", vendorId);
      return res.status(404).json({ message: "Vendor not found" });
    }

    console.log("Vendor found:", vendor.vendorName);
    res.json({ businessHours: vendor.businessHours });
  } catch (error) {
    console.error("Error in fetchhours:", error);
    res.status(500).json({ message: error.message });
  }
};



const updateVendorHours = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { businessHours } = req.body;

    if (!vendorId || !businessHours) {
      return res.status(400).json({ message: "Vendor ID and business hours are required" });
    }

    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    vendor.businessHours = businessHours;
    await vendor.save();

    return res.status(200).json({
      message: "Business hours updated successfully",
      businessHours: vendor.businessHours,
    });
  } catch (error) {
    console.error("Error updating business hours", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};
const vendorLogoutById = async (req, res) => {
  try {
    const { _id } = req.body;

    if (!_id) {
      return res.status(400).json({ message: "Vendor _id is required" });
    }

    // Find vendor by _id
    const vendor = await vendorModel.findById(_id);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found with provided _id" });
    }

    // Log the logout event
    await createAuthLog({
      req,
      user: {
        _id: vendor._id,
        name: vendor.vendorName,
        email: vendor.mobile || vendor.email
      },
      userType: "VENDOR",
      action: "LOGOUT",
      status: "SUCCESS"
    });

    if (vendor.fcmTokens.length > 0) {
      vendor.fcmTokens.pop();
      await vendor.save();
    }

    return res.status(200).json({ message: "Logged out successfully" });
  } catch (error) {
    console.error("Error in logout:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};
const updateVendorVisibility = async (req, res) => {
  const { id } = req.params;
  const { visibility } = req.body;

  if (typeof visibility !== "boolean") {
    return res.status(400).json({ message: "Visibility must be true or false." });
  }

  try {
    const vendor = await vendorModel.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Check if visibility is changing from false to true
    const wasVisible = vendor.visibility;
    const isBecomingVisible = !wasVisible && visibility === true;

    vendor.visibility = visibility;
    await vendor.save();

    // If visibility changed to true and vendor is approved, send notifications to all users
    if (isBecomingVisible && vendor.status === "approved") {
      await sendNewLocationNotificationToAllUsers(vendor);
    }

    return res.status(200).json({
      message: "Vendor visibility updated successfully",
      vendor: {
        _id: vendor._id,
        vendorName: vendor.vendorName,
        visibility: vendor.visibility
      }
    });
  } catch (error) {
    console.error("Error updating visibility:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const deleteBookingsByVendorId = async (req, res) => {
  try {
    const { vendorId } = req.params;

    if (!vendorId) {
      return res.status(400).json({ success: false, message: "Vendor ID is required" });
    }

    const result = await Booking.deleteMany({ vendorId });

    return res.status(200).json({
      success: true,
      message: `Deleted ${result.deletedCount} bookings for vendorId ${vendorId}`,
    });
  } catch (error) {
    console.error("Error deleting bookings:", error);
    return res.status(500).json({ success: false, message: "Server Error" });
  }
};


// In vendorController.js
const updateVendorVisibilityOnly = async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { visibility } = req.body;

    if (typeof visibility !== "boolean") {
      return res.status(400).json({ message: "Visibility must be true or false" });
    }

    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Check if visibility is changing from false to true
    const wasVisible = vendor.visibility;
    const isBecomingVisible = !wasVisible && visibility === true;

    vendor.visibility = visibility;

    // Only update platform fee if visibility is being turned ON and platformfee is "0"
    if (visibility === true && vendor.platformfee === "0") {
      vendor.platformfee = "5";
    }

    await vendor.save();

    // If visibility changed to true and vendor is approved, send notifications to all users
    if (isBecomingVisible && vendor.status === "approved") {
      await sendNewLocationNotificationToAllUsers(vendor);
    }

    res.json({ message: "Vendor visibility updated successfully", vendor });

  } catch (err) {
    console.error("Error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
};


const fetchvisiblevendordata = async (req, res) => {
  try {
    // Fetch vendors with status 'approved' and visibility set to true, exclude password field
    const vendors = await vendorModel.find(
      { status: 'approved', visibility: true },
      { password: 0 }
    );

    if (!vendors || vendors.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No approved and visible vendors found",
      });
    }

    // Map for charge ID to key name
    const chargeMap = {
      A: "carInstant",
      B: "carSchedule",
      C: "carFullDay",
      D: "carMonthly",
      E: "bikeInstant",
      F: "bikeSchedule",
      G: "bikeFullDay",
      H: "bikeMonthly",
      I: "othersInstant",
      J: "othersSchedule",
      K: "othersFullDay",
      L: "othersMonthly"
    };

    const results = [];

    for (const vendor of vendors) {
      const chargesDoc = await Parkingcharges.findOne({ vendorid: vendor.vendorId });

      const categorizedCharges = {};

      if (chargesDoc && chargesDoc.charges) {
        chargesDoc.charges.forEach((charge) => {
          const key = chargeMap[charge.chargeid];
          if (key) {
            categorizedCharges[key] = {
              type: charge.type,
              amount: charge.amount,
              category: charge.category,
            };
          }
        });
      }

      // Add charges inside the vendor object
      const vendorWithCharges = {
        ...vendor.toObject(), // Convert Mongoose document to plain JS object
        charges: categorizedCharges, // Inject charges directly into the vendor
      };

      results.push(vendorWithCharges);
    }

    // Final response
    return res.status(200).json({
      success: true,
      message: "Approved and visible vendors fetched successfully",
      data: results,
    });

  } catch (error) {
    console.error("Error fetching approved and visible vendors:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

// const updateVendorPlatformFee = async (req, res) => {
//   try {
//     const vendorId = req.params.id;
//     const { platformfee } = req.body;

//     // Validate input
//     if (platformfee === undefined || platformfee === null || String(platformfee).trim() === "") {
//       return res.status(400).json({ message: "Platform fee is required" });
//     }

//     // Check if it's a valid non-negative number
//     if (isNaN(platformfee) || Number(platformfee) < 0) {
//       return res.status(400).json({ message: "Platform fee must be a valid non-negative number" });
//     }

//     // Find and update vendor
//     const vendor = await vendorModel.findByIdAndUpdate(
//       vendorId,
//       { platformfee: String(platformfee) },
//       { new: true } // return updated document
//     );

//     if (!vendor) {
//       return res.status(404).json({ message: "Vendor not found" });
//     }

//     res.json({
//       message: "Vendor platform fee updated successfully",
//       vendor: {
//         id: vendor._id,
//         vendorId: vendor.vendorId,
//         vendorName: vendor.vendorName,
//         platformfee: vendor.platformfee
//       }
//     });

//   } catch (err) {
//     console.error("Error updating platform fee:", err);
//     res.status(500).json({ message: "Internal server error" });
//   }
// };


const updateVendorPlatformFee = async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { platformfee, customerplatformfee } = req.body;

    // Validate input
    if (
      platformfee === undefined ||
      platformfee === null ||
      String(platformfee).trim() === ""
    ) {
      return res.status(400).json({ message: "Platform fee is required" });
    }

    // Check if it's a valid non-negative number
    if (isNaN(platformfee) || Number(platformfee) < 0) {
      return res
        .status(400)
        .json({ message: "Platform fee must be a valid non-negative number" });
    }
    const test = await vendorModel.findById(vendorId);
    console.log("test", test);

    // Find and update vendor
    const vendor = await vendorModel.findByIdAndUpdate(
      vendorId,
      { platformfee: String(platformfee), customerplatformfee: String(customerplatformfee) },
      { new: true } // return updated document
    );

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.json({
      message: "Vendor platform fee updated successfully",
      vendor: {
        id: vendor._id,
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        platformfee: vendor.platformfee,
      },
    });
  } catch (err) {
    console.error("Error updating platform fee:", err);
    res.status(500).json({ message: "Internal server error" });
  }
};



const updateVendorPlatformFeeForVendor = async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { customerplatformfee } = req.body;

    // Validate input
    if (customerplatformfee === undefined || customerplatformfee === null || String(customerplatformfee).trim() === "") {
      return res.status(400).json({ message: "Customer platform fee is required" });
    }

    // Check if it's a valid non-negative number
    if (isNaN(customerplatformfee) || Number(customerplatformfee) < 0) {
      return res.status(400).json({ message: "Customer platform fee must be a valid non-negative number" });
    }

    // Find and update vendor
    const vendor = await vendorModel.findByIdAndUpdate(
      vendorId,
      { customerplatformfee: String(customerplatformfee) },
      { new: true } // return updated document
    );

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.json({
      message: "Customer platform fee (for non-user bookings) updated successfully",
      vendor: {
        id: vendor._id,
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        customerplatformfee: vendor.customerplatformfee
      }
    });

  } catch (err) {
    console.error("Error updating vendor platform fee:", err);
    res.status(500).json({ message: "Internal server error" });
  }
};

const updateValidity = async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { day } = req.body;

    console.log(`UpdateValidity Request - Vendor: ${vendorId}, Value: ${day}`);

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const days = parseInt(day, 10);

    // Determine "Today" (Server Local Time)
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const dayStr = String(today.getDate()).padStart(2, "0");
    const todayFormatted = `${year}-${month}-${dayStr}`;

    // If 0 or less, STOP the subscription (remember previous days left if it had any)
    if (isNaN(days) || days <= 0) {
      if (vendor.subscriptionleft > 0) {
        vendor.previoussubscriptionleft = vendor.subscriptionleft;
      }
      vendor.subscription = "false";
      vendor.subscriptionleft = 0;
      vendor.subscriptionenddate = todayFormatted;

      await vendor.save();

      return res.status(200).json({
        success: true,
        message: "Vendor subscription stopped successfully",
        vendor: {
          id: vendor._id,
          vendorId: vendor.vendorId,
          vendorName: vendor.vendorName,
          subscription: vendor.subscription,
          subscriptionleft: vendor.subscriptionleft,
          previoussubscriptionleft: vendor.previoussubscriptionleft || 0,
          subscriptionenddate: vendor.subscriptionenddate,
        },
      });
    }

    // If day > 0, RESUME the subscription with given validity from today
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + days);

    const endYear = endDate.getFullYear();
    const endMonth = String(endDate.getMonth() + 1).padStart(2, "0");
    const endDayStr = String(endDate.getDate()).padStart(2, "0");
    const newSubscriptionEndDate = `${endYear}-${endMonth}-${endDayStr}`;

    vendor.subscription = "true";
    vendor.subscriptionleft = days;
    vendor.subscriptionenddate = newSubscriptionEndDate;
    vendor.previoussubscriptionleft = 0; // Cleared as subscription is now restored

    await vendor.save();

    return res.status(200).json({
      success: true,
      message: `Vendor subscription updated successfully (${days} days validity)`,
      vendor: {
        id: vendor._id,
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        subscription: vendor.subscription,
        subscriptionleft: vendor.subscriptionleft,
        previoussubscriptionleft: vendor.previoussubscriptionleft || 0,
        subscriptionenddate: vendor.subscriptionenddate,
      },
    });
  } catch (err) {
    console.error("Error updating subscription validity:", err);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: err.message,
    });
  }
};

const updateSubscriptionStatus = async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { status } = req.body;

    console.log(`UpdateSubscriptionStatus Request - Vendor: ${vendorId}, Status: ${status}`);

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const isActive = status === "active" || status === "true" || status === true;
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const dayStr = String(today.getDate()).padStart(2, "0");
    const todayFormatted = `${year}-${month}-${dayStr}`;

    if (isActive) {
      vendor.subscription = "true";
      // If validity is 0 or less, restore previous validity or default to 30 days
      const currentDays = parseInt(vendor.subscriptionleft || 0, 10);
      let restoreDays = currentDays > 0 ? currentDays : (vendor.previoussubscriptionleft > 0 ? vendor.previoussubscriptionleft : 30);
      vendor.subscriptionleft = restoreDays;
      vendor.previoussubscriptionleft = 0;

      const endDate = new Date(today);
      endDate.setDate(endDate.getDate() + restoreDays);
      const endYear = endDate.getFullYear();
      const endMonth = String(endDate.getMonth() + 1).padStart(2, "0");
      const endDayStr = String(endDate.getDate()).padStart(2, "0");
      vendor.subscriptionenddate = `${endYear}-${endMonth}-${endDayStr}`;
    } else {
      // Inactive
      if (vendor.subscriptionleft > 0) {
        vendor.previoussubscriptionleft = vendor.subscriptionleft;
      }
      vendor.subscription = "false";
      vendor.subscriptionleft = 0;
      vendor.subscriptionenddate = todayFormatted;
    }

    await vendor.save();

    return res.status(200).json({
      success: true,
      message: `Vendor subscription status updated to ${isActive ? "Active" : "Inactive"} successfully`,
      vendor: {
        id: vendor._id,
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        subscription: vendor.subscription,
        subscriptionleft: vendor.subscriptionleft,
        previoussubscriptionleft: vendor.previoussubscriptionleft || 0,
        subscriptionenddate: vendor.subscriptionenddate,
      },
    });
  } catch (err) {
    console.error("Error updating subscription status:", err);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: err.message,
    });
  }
};




const vendoridlogin = async (req, res) => {
  try {
    const { vendorId, password } = req.body;

    // Validate input
    if (!vendorId || !password) {
      return res
        .status(400)
        .json({ message: "Vendor ID and password are required" });
    }

    // Find vendor by vendorId
    const vendor = await vendorModel.findOne({ vendorId });
    if (!vendor) {
      await createAuthLog({
        req,
        user: { name: "Unknown", vendorId },
        userType: "UNKNOWN",
        action: "LOGIN_FAILED",
        status: "FAILED",
        reason: "Vendor not found",
      });
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Compare password
    const isPasswordValid = await bcrypt.compare(password, vendor.password);
    if (!isPasswordValid) {
      await createAuthLog({
        req,
        user: vendor,
        userType: "VENDOR",
        action: "LOGIN_FAILED",
        status: "FAILED",
        reason: "Incorrect password",
      });
      return res.status(401).json({ message: "Incorrect password" });
    }



    // Return success response with vendor details
    await createAuthLog({
      req,
      user: vendor,
      userType: "VENDOR",
      action: "LOGIN",
      status: "SUCCESS",
    });

    return res.status(200).json({
      message: "Login successful",
      vendorId: vendor.vendorId,
      vendorName: vendor.vendorName,
      contacts: vendor.contacts,
      latitude: vendor.latitude,
      longitude: vendor.longitude,
      address: vendor.address,
    });
  } catch (err) {
    console.error("Error in vendor login", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// Helper function to send new location notification to all users
const sendNewLocationNotificationToAllUsers = async (vendor) => {
  try {
    // Get vendor landmark or address
    const landmark = vendor.landMark || vendor.address || "your area";

    // Get all users
    const users = await userModel.find({}, { uuid: 1, userfcmTokens: 1 });

    if (!users || users.length === 0) {
      console.log("No users found to send notifications");
      return;
    }

    console.log(`Sending new location notification to ${users.length} users for vendor: ${vendor.vendorName}`);

    // Get current date and time in IST (matching existing notification format)
    const now = new Date();
    const nowInIndia = now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    const [datePart, timePart] = nowInIndia.split(", ");
    const [day, month, year] = datePart.split("/");
    const notificationDate = `${day}-${month}-${year}`;
    const notificationTime = timePart; // Keep full time string
    const notificationDateTime = `${notificationDate} ${notificationTime}`;

    // Prepare notification data
    const title = "New Location Added Nearby";
    const message = `New parking space now available near ${landmark}! Check it out.`;

    let savedCount = 0;
    let fcmSentCount = 0;
    let fcmFailedCount = 0;

    // Send notification to each user
    for (const user of users) {
      try {
        // Create and save notification
        const notification = new Notification({
          userId: user.uuid || user._id.toString(),
          vendorId: vendor._id.toString(),
          bookingId: "", // Empty for new location notifications
          title: title,
          message: message,
          vehicleType: "",
          vehicleNumber: "",
          createdAt: now,
          read: false,
          sts: "new_location",
          bookingtype: "",
          vendorname: vendor.vendorName || "",
          parkingDate: "",
          parkingTime: "",
          bookingdate: "",
          schedule: "",
          notificationdtime: notificationDateTime,
          status: "new_location",
        });

        await notification.save();
        savedCount++;

        // Send FCM notification if user has tokens
        if (user.userfcmTokens && user.userfcmTokens.length > 0) {
          const fcmMessage = {
            notification: {
              title: title,
              body: message,
            },
            data: {
              type: "new_location",
              vendorId: vendor._id.toString(),
              vendorName: vendor.vendorName || "",
              landmark: landmark,
            },
            tokens: user.userfcmTokens,
          };

          try {
            const response = await admin.messaging().sendEachForMulticast(fcmMessage);
            fcmSentCount += response.successCount;
            fcmFailedCount += response.failureCount;
          } catch (fcmError) {
            console.error(`Error sending FCM to user ${user.uuid}:`, fcmError);
            fcmFailedCount++;
          }
        }
      } catch (error) {
        console.error(`Error processing notification for user ${user.uuid}:`, error);
      }
    }

    console.log(`New location notifications sent: ${savedCount} saved, ${fcmSentCount} FCM sent, ${fcmFailedCount} FCM failed`);
  } catch (error) {
    console.error("Error sending new location notifications to all users:", error);
  }
};

// Get toggle states for a vendor
const getToggleStates = async (req, res) => {
  try {
    const { vendorId } = req.params;

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    return res.status(200).json({
      bookEnabled: vendor.bookEnabled ?? false,
      printEnabled: vendor.printEnabled ?? false,
      exitEnabled: vendor.exitEnabled ?? false,
      vehicleUploadEnabled: vendor.vehicleUploadEnabled ?? false,
      bookAndShowEnabled: vendor.bookAndShowEnabled ?? true,
      valetEnabled: vendor.valetEnabled ?? false,
      valetCharge: vendor.valetCharge ?? "0",
      customerPaymentEnabled: vendor.customerPaymentEnabled ?? true,
      fosEnabled: vendor.fosEnabled ?? false,
      fosProviders: Array.isArray(vendor.fosProviders) ? vendor.fosProviders : [],
      boomBarrierEnabled: vendor.boomBarrierEnabled ?? false,
    });
  } catch (error) {
    console.error("Error fetching toggle states:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// Update toggle states for a vendor
const updateToggleStates = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { bookEnabled, printEnabled, exitEnabled, vehicleUploadEnabled, bookAndShowEnabled, valetEnabled, valetCharge, customerPaymentEnabled } = req.body;

    if (!vendorId) {
      return res.status(400).json({ message: "Vendor ID is required" });
    }

    const vendor = await vendorModel.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Update toggle states
    if (bookEnabled !== undefined) {
      vendor.bookEnabled = bookEnabled;
    }
    if (printEnabled !== undefined) {
      vendor.printEnabled = printEnabled;
    }
    if (exitEnabled !== undefined) {
      vendor.exitEnabled = exitEnabled;
    }
    if (vehicleUploadEnabled !== undefined) {
      vendor.vehicleUploadEnabled = vehicleUploadEnabled;
    }
    if (bookAndShowEnabled !== undefined) {
      vendor.bookAndShowEnabled = bookAndShowEnabled;
    }

    if (valetEnabled !== undefined) {
      vendor.valetEnabled = valetEnabled;
    }
    if (valetCharge !== undefined) {
      vendor.valetCharge = valetCharge;
    }
    if (customerPaymentEnabled !== undefined) {
      vendor.customerPaymentEnabled = customerPaymentEnabled;
    }

    await vendor.save();

    return res.status(200).json({
      message: "Toggle states updated successfully",
      bookEnabled: vendor.bookEnabled,
      printEnabled: vendor.printEnabled,
      exitEnabled: vendor.exitEnabled,
      vehicleUploadEnabled: vendor.vehicleUploadEnabled,
      bookAndShowEnabled: vendor.bookAndShowEnabled,
      valetEnabled: vendor.valetEnabled,
      valetCharge: vendor.valetCharge,
      customerPaymentEnabled: vendor.customerPaymentEnabled,
    });
  } catch (error) {
    console.error("Error updating toggle states:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};


const getReturnMinutes = async (req, res) => {
  try {
    const { vendor_id } = req.query;
    if (!vendor_id) {
      return res.status(400).json({ message: "Vendor ID is required" })
    }
    const vendor = await vendorModel.findById(vendor_id, { vehicleReturnTime: 1 });
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" })
    }
    return res.status(200).json({ message: "Return minutes fetched successfully", data: vendor.vehicleReturnTime })
  } catch (error) {
    console.error("Error fetching return minutes:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

module.exports = {
  getReturnMinutes,
  updateValidity,
  updateSubscriptionStatus,
  vendoridlogin,
  updateVendorPlatformFee,
  updateVendorPlatformFeeForVendor,
  updateVendorVisibilityOnly,
  fetchvisiblevendordata,
  deleteBookingsByVendorId,
  fetchhours,
  vendorLogoutById,
  updateVendorVisibility,
  updateVendorHours,
  vendorSignup,
  vendorLogin,
  accountantLogin,
  vendorForgotPassword,
  verifyOTP,
  vendorChangePassword,
  fetchVendorData,
  fetchAccountantData,
  fetchAllVendorData,
  sendNewLocationNotificationToAllUsers,
  updateVendorData,
  fetchSlotVendorData,
  fetchVendorSubscription,
  updateParkingEntriesVendorData,
  updateVendorSubscription,
  fetchVendorSubscriptionLeft,
  myspacereg,

  fetchspacedata,
  getVendorTrialStatus,
  updatespacedata,
  fetchsinglespacedata,
  fetchAllVendorDetails,
  updateVendorStatus,
  updateVendor,
  addExtraDaysToSubscription,
  getToggleStates,
  updateToggleStates,
};