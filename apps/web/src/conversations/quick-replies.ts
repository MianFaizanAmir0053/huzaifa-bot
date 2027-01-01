// Ready sentences for the reply box. They only ask or thank: nothing in them is a promise about stock, prices or delivery.
const REPLIES = {
  en: [
    "Hello! How can we help you?",
    "One moment please, we're checking.",
    "Which size do you need?",
    "Please send a photo of the piece you like.",
    "Please send your full name, address and phone number.",
    "Thank you! Message us any time if you need something else.",
  ],
  roman_ur: [
    "Assalam o alaikum! Hum aap ki kya madad kar sakte hain?",
    "Ek minute, check kar ke batate hain.",
    "Aap ko kaunsa size chahiye?",
    "Jo piece pasand hai us ki photo bhej dein.",
    "Apna poora naam, address aur phone number bhej dein.",
    "Shukriya! Kuch aur chahiye ho to zaroor batayein.",
  ],
  ur: [
    "السلام علیکم! ہم آپ کی کیا مدد کر سکتے ہیں؟",
    "ایک منٹ، چیک کر کے بتاتے ہیں۔",
    "آپ کو کون سا سائز چاہیے؟",
    "جو پیس پسند ہے اس کی تصویر بھیج دیں۔",
    "اپنا پورا نام، پتہ اور فون نمبر بھیج دیں۔",
    "شکریہ! کچھ اور چاہیے ہو تو ضرور بتائیں۔",
  ],
};

// In the language the customer writes in, as far as the bot knows it.
export const quickReplies = (language: string | null): string[] => REPLIES[language as keyof typeof REPLIES] ?? REPLIES.en;
