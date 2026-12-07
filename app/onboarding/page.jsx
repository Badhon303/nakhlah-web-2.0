"use client";

import { FreshDateMascot } from "@/components/nakhlah/DateMascot";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { ProgressSteps } from "@/components/nakhlah/ProgressSteps";
import { ThemeToggle } from "@/components/nakhlah/ThemeToggle";
import Image from "next/image";
import Link from "next/link";
import { ProficiencyStep } from "@/components/nakhlah/onboarding/ProficiencyStep";
import { GoalStep } from "@/components/nakhlah/onboarding/GoalStep";
import { PurposeStep } from "@/components/nakhlah/onboarding/PurposeStep";
import { CountryStep } from "@/components/nakhlah/onboarding/CountryStep";
import { getCountryName } from "@/components/nakhlah/onboarding/CountryPicker";
import { UserSourceStep } from "@/components/nakhlah/onboarding/UserSourceStep";
import { InterestsStep } from "@/components/nakhlah/onboarding/InterestsStep";
import { ProfileInfoStep } from "@/components/nakhlah/onboarding/ProfileInfoStep";
import { AgeStep } from "@/components/nakhlah/onboarding/AgeStep";
import { AccountStep } from "@/components/nakhlah/onboarding/AccountStep";
import { CompletionStep } from "@/components/nakhlah/onboarding/CompletionStep";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { clearJourneyScrollOverrides } from "@/lib/journeyScroll";
import { registerUser } from "@/lib/authUtils";
import {
  fetchCurrentUser,
  fetchMyProfile,
  refreshAccessToken,
  createUserProfile,
  updateMyProfile,
} from "@/services/api/auth";
import { useOnboardingGlobalsStore } from "@/stores/useOnboardingGlobalsStore";
import { signIn } from "next-auth/react";
import { toast } from "@/components/nakhlah/Toast";
import { buildApiUrl } from "@/lib/api-config";
import { trackEvent } from "@/lib/monitoring/analytics";

const steps = [
  { id: 1, label: "Strength" },
  { id: 2, label: "Goal" },
  { id: 3, label: "Purpose" },
  { id: 4, label: "Country" },
  { id: 5, label: "Source" },
  { id: 6, label: "Interests" },
  { id: 7, label: "Profile" },
  { id: 8, label: "Age" },
  { id: 9, label: "Account" },
  { id: 10, label: "Ready!" },
];

const mediaCandidates = [
  "strengthsMedia",
  "strengthMedia",
  "goalMedia",
  "goalPicture",
  "purposeMedia",
  "purposePicture",
  "countryMedia",
  "countryPicture",
  "sourcePicture",
  "sourceMedia",
  "interestPicture",
  "interestMedia",
  "media",
  "image",
  "picture",
  "icon",
  "thumbnail",
  "asset",
];

const getMediaObject = (item, preferredKeys = []) => {
  if (!item || typeof item !== "object") return null;

  const keysToCheck = [...preferredKeys, ...mediaCandidates];
  for (const key of keysToCheck) {
    const value = item?.[key];
    if (!value) continue;
    if (typeof value === "string") return { url: value };
    if (value?.url) return value;
  }

  if (Array.isArray(item?.media)) {
    const mediaEntry = item.media.find(
      (entry) => entry?.url || entry?.media?.url,
    );
    if (mediaEntry?.url) return mediaEntry;
    if (mediaEntry?.media?.url) return mediaEntry.media;
  }

  if (item?.url) {
    return { url: item.url, alt: item.alt };
  }

  return null;
};

const normalizeOnboardingData = (data) => {
  if (!data || typeof data !== "object") return data;

  const normalizedLanguageStrengthList = (
    data?.languageStrength?.strengthsList || []
  ).map((entry) => ({
    ...entry,
    strengthsMedia: getMediaObject(entry, ["strengthsMedia", "strengthMedia"]),
  }));

  const normalizedGoalList = (
    data?.Goal?.goalList ||
    data?.goal?.goalList ||
    []
  ).map((entry) => ({
    ...entry,
    goalMedia: getMediaObject(entry, ["goalMedia", "goalPicture"]),
  }));

  const normalizedPurposeList = (data?.purpose?.purposeList || []).map(
    (entry) => ({
      ...entry,
      purposeMedia: getMediaObject(entry, ["purposeMedia", "purposePicture"]),
    }),
  );

  const normalizedCountryList = (
    data?.Country?.countryList ||
    data?.country?.countryList ||
    []
  ).map((entry) => ({
    ...entry,
    countryMedia: getMediaObject(entry, ["countryMedia", "countryPicture"]),
  }));

  const normalizedSourceList = (data?.userSource?.sourceList || []).map(
    (entry) => ({
      ...entry,
      sourcePicture: getMediaObject(entry, ["sourcePicture", "sourceMedia"]),
    }),
  );

  const normalizedInterestList = (data?.interests?.interestList || []).map(
    (entry) => ({
      ...entry,
      interestPicture: getMediaObject(entry, [
        "interestPicture",
        "interestMedia",
      ]),
    }),
  );

  return {
    ...data,
    languageStrength: {
      ...(data?.languageStrength || {}),
      strengthsList: normalizedLanguageStrengthList,
    },
    Goal: {
      ...(data?.Goal || data?.goal || {}),
      goalList: normalizedGoalList,
    },
    purpose: {
      ...(data?.purpose || {}),
      purposeList: normalizedPurposeList,
    },
    Country: {
      ...(data?.Country || data?.country || {}),
      countryList: normalizedCountryList,
    },
    userSource: {
      ...(data?.userSource || {}),
      sourceList: normalizedSourceList,
    },
    interests: {
      ...(data?.interests || {}),
      interestList: normalizedInterestList,
    },
  };
};

export default function Onboarding() {
  const router = useRouter();
  const [isSocialSignup, setIsSocialSignup] = useState(false);
  const [isAuthResolved, setIsAuthResolved] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [proficiencyLevel, setProficiencyLevel] = useState("");
  const [dailyGoal, setDailyGoal] = useState("");
  const [purpose, setPurpose] = useState("");
  const [country, setCountry] = useState("");
  const [userSource, setUserSource] = useState("");
  const [interests, setInterests] = useState([]);
  const [fullName, setFullName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [phoneCountry, setPhoneCountry] = useState("");
  const [profilePicture, setProfilePicture] = useState(null);
  const [profileFileError, setProfileFileError] = useState("");
  const [profileContactError, setProfileContactError] = useState("");
  const [profileNameError, setProfileNameError] = useState("");
  const [profileEmailError, setProfileEmailError] = useState("");
  const [age, setAge] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");

  const rawOnboardingData = useOnboardingGlobalsStore((state) => state.data);
  const isLoadingGlobals = useOnboardingGlobalsStore(
    (state) => state.isLoading,
  );
  const globalsError = useOnboardingGlobalsStore((state) => state.error);
  const fetchOnboardingGlobals = useOnboardingGlobalsStore(
    (state) => state.fetchOnboardingGlobals,
  );
  const onboardingData = useMemo(
    () => normalizeOnboardingData(rawOnboardingData),
    [rawOnboardingData],
  );
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const isLoadingOnboarding = isCheckingAuth || isLoadingGlobals;
  const loadingError = globalsError || "";
  const [isRegistering, setIsRegistering] = useState(false);
  const registrationTrackedRef = useRef(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const getMediaUrl = (url) => {
    if (!url) return "";
    return buildApiUrl(url);
  };

  const getActiveAccessToken = async () => {
    const session = await fetch("/api/auth/session")
      .then((res) => res.json())
      .catch(() => null);

    if (session?.accessToken) {
      return session.accessToken;
    }

    if (!session?.user?.id) {
      return null;
    }

    const refreshResult = await refreshAccessToken(session?.accessToken);
    const meResult = await fetchCurrentUser(
      refreshResult?.token || session?.accessToken,
    );

    if (meResult.success && meResult.token) {
      return meResult.token;
    }

    if (refreshResult.success && refreshResult.token) {
      return refreshResult.token;
    }

    return null;
  };

  const loadOnboardingData = async () => {
    setIsCheckingAuth(true);

    // Check auth status
    try {
      const session = await fetch("/api/auth/session")
        .then((res) => res.json())
        .catch(() => null);
      setIsAuthenticated(!!session?.user?.id);
    } catch (error) {
      setIsAuthenticated(false);
    }

    setIsCheckingAuth(false);

    // The onboarding option lists rarely change, so this is served from the
    // shared store's cache after the first successful fetch (this session).
    await fetchOnboardingGlobals({
      resolveFallbackToken: getActiveAccessToken,
    });
  };

  useEffect(() => {
    loadOnboardingData();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const query = new URLSearchParams(window.location.search);
    setIsSocialSignup(query.get("social") === "1");
  }, []);

  useEffect(() => {
    if (!isSocialSignup) {
      setIsAuthResolved(true);
      return;
    }

    let cancelled = false;

    const resolveSocialAccess = async () => {
      const token = await getActiveAccessToken();
      if (!token || cancelled) {
        if (!cancelled) setIsAuthResolved(true);
        return;
      }

      const profileResult = await fetchMyProfile(token);
      if (cancelled) return;

      if (profileResult.success && profileResult.profile) {
        router.replace("/");
        return;
      }

      setIsAuthResolved(true);
    };

    resolveSocialAccess();

    return () => {
      cancelled = true;
    };
  }, [isSocialSignup, router]);

  const selectedValues = useMemo(() => {
    const strength = onboardingData?.languageStrength?.strengthsList?.find(
      (item) => item.id === proficiencyLevel,
    );
    const selectedPurpose = onboardingData?.purpose?.purposeList?.find(
      (item) => item.id === purpose,
    );
    const selectedCountry = country
      ? { countryCode: country, countryName: getCountryName(country) }
      : null;
    const selectedSource = onboardingData?.userSource?.sourceList?.find(
      (item) => item.id === userSource,
    );
    const selectedAge = onboardingData?.age?.ageList?.find(
      (item) => item.id === age,
    );
    const selectedInterests = onboardingData?.interests?.interestList?.filter(
      (item) => interests.includes(item.id),
    );

    return {
      strength,
      selectedPurpose,
      selectedCountry,
      selectedSource,
      selectedAge,
      selectedInterests,
    };
  }, [
    onboardingData,
    proficiencyLevel,
    purpose,
    country,
    userSource,
    interests,
    age,
  ]);

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return proficiencyLevel !== "";
      case 2:
        return dailyGoal !== "";
      case 3:
        return purpose !== "";
      case 4:
        return country !== "";
      case 5:
        return userSource !== "";
      case 6:
        return interests.length > 0;
      case 7:
        return (
          fullName.trim().length > 1 &&
          contactNumber.trim().length > 0 &&
          !profileFileError &&
          !profileContactError &&
          !profileNameError
        );
      case 8:
        return age !== "";
      case 9:
        return isSocialSignup
          ? true
          : email.trim().length > 0 &&
              !profileEmailError &&
              password.trim().length >= 6 &&
              confirmPassword.trim().length >= 6 &&
              !confirmPasswordError;
      default:
        return true;
    }
  };

  const handleNext = async () => {
    if (isSocialSignup && currentStep === 8) {
      trackEvent("onboarding_step_complete", {
        step_number: currentStep,
        skipped: false,
      });
      setCurrentStep(10);
      return;
    }

    if (currentStep === 9) {
      trackEvent("onboarding_step_complete", {
        step_number: currentStep,
        skipped: false,
      });
      await handleRegistration();
      return;
    }

    if (currentStep < steps.length) {
      trackEvent("onboarding_step_complete", {
        step_number: currentStep,
        skipped: false,
      });
      setCurrentStep((s) => s + 1);
    }
  };

  const handleBack = () => {
    if (currentStep === 1) {
      router.push("/get-started");
    } else if (currentStep > 1) {
      setCurrentStep((s) => s - 1);
    }
  };

  const handleSkip = () => {
    trackEvent("onboarding_step_complete", {
      step_number: currentStep,
      skipped: true,
    });
    // Clear selection for current step before moving to next
    switch (currentStep) {
      case 1: // Strength
        setProficiencyLevel("");
        break;
      case 2: // Goal
        setDailyGoal("");
        break;
      case 3: // Purpose
        setPurpose("");
        break;
      case 4: // Country
        setCountry("");
        setPhoneCountry("");
        break;
      case 5: // Source
        setUserSource("");
        break;
      case 6: // Interests
        setInterests([]);
        break;
      case 7: // Profile
        setFullName("");
        setContactNumber("");
        setProfilePicture(null);
        break;
      case 8: // Age
        setAge("");
        break;
    }
    setCurrentStep((s) => s + 1);
  };

  const toggleInterest = (interestId) => {
    setInterests((prev) =>
      prev.includes(interestId)
        ? prev.filter((id) => id !== interestId)
        : [...prev, interestId],
    );
  };

  const handleRegistration = async () => {
    if (isSocialSignup) {
      setCurrentStep(10);
      return;
    }

    if (!email || !password) {
      toast.error("Email and password are required");
      return;
    }

    setIsRegistering(true);

    try {
      const result = await registerUser(email, password);

      if (!result.success) {
        toast.error(result.error || "Registration failed");
        setIsRegistering(false);
        return;
      }

      if (!registrationTrackedRef.current) {
        trackEvent("sign_up", { method: "password" });
        registrationTrackedRef.current = true;
      }
      toast.success("Registration successful!");

      const signInResult = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (signInResult?.error) {
        toast.error(
          "Registration successful but auto-login failed. Please login manually.",
        );
        setIsRegistering(false);
        return;
      }

      setCurrentStep(10);
    } catch (error) {
      console.error("Registration error:", error);
      toast.error("An error occurred during registration");
    } finally {
      setIsRegistering(false);
    }
  };

  const handleComplete = async () => {
    const token = await getActiveAccessToken();

    if (!token) {
      toast.error("Session not found. Please try logging in again.");
      return;
    }

    const languageStrength = selectedValues.strength?.strengthsTitle || "";

    const profileData = {
      onboardInfo: {
        age: selectedValues.selectedAge?.ageTitle || age.toString(),
        country: selectedValues.selectedCountry?.countryName || "",
        purpose: selectedValues.selectedPurpose?.purposeTitle || "",
        goalTime: parseInt(dailyGoal) || 10,
        userSource: (
          selectedValues.selectedSource?.sourceName || ""
        ).toLowerCase(),
        languageStrength,
      },
      fullName: fullName.trim(),
      contactNumber: contactNumber.trim(),
    };

    const profileResult = isSocialSignup
      ? await createUserProfile(profileData, profilePicture || null, token)
      : await updateMyProfile(profileData, profilePicture || null, token);

    if (!profileResult.success) {
      toast.error(profileResult.error || "Failed to save profile");
      return;
    }

    if (isSocialSignup) {
      trackEvent("sign_up", { method: "google" });
    }

    localStorage.setItem(
      "nakhlah_onboarding",
      JSON.stringify({
        proficiencyLevel,
        dailyGoal,
        purpose,
        country,
        userSource,
        interests,
        fullName,
        contactNumber,
        phoneCountry,
        age,
        email,
        completed: true,
      }),
    );
    localStorage.removeItem("nakhlah_profile_prompt_pending");

    if (typeof window !== "undefined") {
      clearJourneyScrollOverrides();
      sessionStorage.setItem("nakhlah:journey-needs-refresh", "true");
    }

    // toast.success("Profile created successfully!");
    router.push("/");
    router.refresh();
  };

  const handleProfileInfoChange = useCallback((fields) => {
    if (fields.fullName !== undefined) setFullName(fields.fullName);
    if (fields.contactNumber !== undefined)
      setContactNumber(fields.contactNumber);
    if (fields.countryCode !== undefined) setPhoneCountry(fields.countryCode);
    if (fields.profilePicture !== undefined)
      setProfilePicture(fields.profilePicture);
    if (fields.fileError !== undefined) setProfileFileError(fields.fileError);
    if (fields.contactError !== undefined)
      setProfileContactError(fields.contactError);
    if (fields.nameError !== undefined) setProfileNameError(fields.nameError);
  }, []);

  const handleAccountChange = useCallback((fields) => {
    if (fields.email !== undefined) setEmail(fields.email);
    if (fields.password !== undefined) setPassword(fields.password);
    if (fields.confirmPassword !== undefined)
      setConfirmPassword(fields.confirmPassword);
    if (fields.confirmPasswordError !== undefined)
      setConfirmPasswordError(fields.confirmPasswordError);
    if (fields.emailError !== undefined)
      setProfileEmailError(fields.emailError);
  }, []);

  const renderStep = () => {
    switch (currentStep) {
      case 1:
        return (
          <ProficiencyStep
            title={onboardingData?.languageStrength?.strengthsTitleTop}
            levels={onboardingData?.languageStrength?.strengthsList || []}
            selectedLevel={proficiencyLevel}
            onSelect={setProficiencyLevel}
            getMediaUrl={getMediaUrl}
          />
        );
      case 2:
        return (
          <GoalStep
            title={onboardingData?.Goal?.goalTimeTopTitle}
            goals={onboardingData?.Goal?.goalList || []}
            selectedGoal={dailyGoal}
            onSelect={setDailyGoal}
            getMediaUrl={getMediaUrl}
          />
        );
      case 3:
        return (
          <PurposeStep
            title={onboardingData?.purpose?.purposeTitleTop}
            purposes={onboardingData?.purpose?.purposeList || []}
            selectedPurpose={purpose}
            onSelect={setPurpose}
            getMediaUrl={getMediaUrl}
          />
        );
      case 4:
        return (
          <CountryStep
            title={onboardingData?.Country?.countryNameTop}
            selectedCountry={country}
            onSelect={(countryCode) => {
              setCountry(countryCode);
              setPhoneCountry(countryCode);
            }}
          />
        );
      case 5:
        return (
          <UserSourceStep
            title={onboardingData?.userSource?.sourceNameTop}
            sources={onboardingData?.userSource?.sourceList || []}
            userSource={userSource}
            onSelect={({ userSource: source }) => {
              if (source !== undefined) setUserSource(source);
            }}
            getMediaUrl={getMediaUrl}
          />
        );
      case 6:
        return (
          <InterestsStep
            title={onboardingData?.interests?.interestTitleTop}
            interests={onboardingData?.interests?.interestList || []}
            selectedInterests={interests}
            onToggle={toggleInterest}
            getMediaUrl={getMediaUrl}
          />
        );
      case 7:
        return (
          <ProfileInfoStep
            fullName={fullName}
            contactNumber={contactNumber}
            countryCode={phoneCountry || country}
            profilePicture={profilePicture}
            onChange={handleProfileInfoChange}
          />
        );
      case 8:
        return (
          <AgeStep
            title={onboardingData?.age?.ageTitleTop || "How old are you?"}
            ages={onboardingData?.age?.ageList || []}
            selectedAge={age}
            onSelect={setAge}
          />
        );
      case 9:
        if (isSocialSignup) return null;
        return (
          <AccountStep
            email={email}
            password={password}
            confirmPassword={confirmPassword}
            onChange={handleAccountChange}
          />
        );
      case 10:
        return (
          <CompletionStep
            language={"arabic"}
            dailyGoal={dailyGoal}
            quizScore={0}
            onComplete={handleComplete}
          />
        );
      default:
        return null;
    }
  };

  if (!isAuthResolved || isLoadingOnboarding) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4 py-6">
        <div className="text-center space-y-3 max-w-sm">
          <FreshDateMascot mood="excited" size="xxxl" />
          <p className="text-muted-foreground font-medium">
            Preparing your learning path...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="sticky top-0 z-50 bg-background/80 backdrop-blur-md border-b border-border">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between shrink-0">
          <Link
            href={isAuthenticated ? "/" : "/auth/login"}
            className="flex items-center gap-3 hover:opacity-80 transition-opacity shrink-0"
          >
            <Image
              src="/Nakhlah_Logo.webp"
              alt="Nakhlah logo"
              width={32}
              height={32}
              className="w-8 h-8 rounded-lg object-cover shrink-0"
              priority
            />
            <span className="text-xl font-bold text-foreground shrink-0">
              Nakhlah
            </span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      {currentStep < steps.length && (
        <div className="container mx-auto px-4 py-4">
          <div className="max-w-[520px] mx-auto flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleBack}
              disabled={isRegistering}
              className="shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div className="flex-1 min-w-0">
              <ProgressSteps steps={steps} currentStep={currentStep} />
            </div>
          </div>
        </div>
      )}

      <main
        className={cn(
          "flex-1 container mx-auto px-4 py-6 flex justify-center",
          currentStep === steps.length ? "items-center" : "items-start",
        )}
      >
        {isLoadingOnboarding ? (
          <div className="w-full max-w-xl mx-auto text-center text-muted-foreground">
            Loading onboarding options...
          </div>
        ) : loadingError ? (
          <div className="w-full max-w-xl mx-auto text-center space-y-4">
            <p className="text-destructive">{loadingError}</p>
            <Button variant="outline" onClick={loadOnboardingData}>
              Retry
            </Button>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.28 }}
              className="w-full"
            >
              {renderStep()}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {currentStep < steps.length && (
        <footer className="sticky bottom-0 bg-background/80 backdrop-blur-md border-t border-border pb-[var(--sab)]">
          <div className="container px-4 py-4 flex items-center justify-between max-w-xl mx-auto">
            {[1, 2, 3, 4, 5, 6, 7, 8].includes(currentStep) && (
              <Button
                variant="ghost"
                onClick={handleSkip}
                disabled={isRegistering}
                className="gap-2 text-muted-foreground hover:text-foreground"
              >
                Skip
              </Button>
            )}
            <Button
              onClick={handleNext}
              disabled={
                isLoadingOnboarding ||
                !!loadingError ||
                !canProceed() ||
                isRegistering
              }
              className="gap-2 bg-gradient-to-r from-violet-500 to-indigo-500 text-white ml-auto"
            >
              {isRegistering ? "Creating Account..." : "Continue"}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </footer>
      )}
    </div>
  );
}
