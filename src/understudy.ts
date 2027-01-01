import { kindsOf, PAIR, QUESTIONS, type Figure, type Kind, type Game, type Mystery, type Outline, type Plan, type Product, type Question, type RoundPlan, type Secret } from "./game.ts";

/** What the show is made from when the AI is away, so a show never stops halfway. */
export const OPENING = "Welcome to the show! Two players, a few rounds, and only one of you leaves with the bragging rights. {creator}, {guest}, let's play!";
const TITLES: Record<Kind, string[]> = {
  quiz: ["Quick Fire", "Know It Or Blow It", "Fast Facts"],
  badly: ["Lost in Translation", "Say What?", "Badly Put"],
  clues: ["What Am I?", "Getting Warmer", "Five To Find It"],
  sell: ["The Hard Sell", "Take My Money", "Pitch Perfect"],
  closest: ["Pin The Number", "Close Enough", "Ballpark"],
  dare: ["Show Me Something", "On Camera", "Thirty Seconds"],
};
const INTROS: Record<Kind, string> = { quiz: "Fingers on buttons.", badly: "Time to explain things terribly.", dare: "This one's on camera.", clues: "Five clues, and they get easier.", sell: "Time to sell something useless.", closest: "Nearest number wins." };
const q = (question: string, right: string, wrong: string[], aside: string): Question => { const correct = question.length % 4; const options = [...wrong]; options.splice(correct, 0, right); return { question, options, correct, aside }; };
const QUIZ = [
  q("How many legs does a spider have?", "Eight", ["Six", "Ten", "Twelve"], "That's a lot of shoes."),
  q("Which planet is known as the Red Planet?", "Mars", ["Venus", "Jupiter", "Saturn"], "Red, dusty and no parking."),
  q("What do bees make?", "Honey", ["Milk", "Silk", "Butter"], "And they never take a day off."),
  q("Which ocean is the largest?", "The Pacific", ["The Atlantic", "The Indian", "The Arctic"], "It covers about a third of the planet."),
  q("How many sides does a hexagon have?", "Six", ["Five", "Seven", "Eight"], "Ask any bee."),
  q("What is frozen water called?", "Ice", ["Steam", "Fog", "Dew"], "I thought I'd give you that one."),
  q("Which animal is the tallest in the world?", "The giraffe", ["The elephant", "The camel", "The ostrich"], "Imagine buying it a scarf."),
  q("What is the capital of France?", "Paris", ["Lyon", "Nice", "Rome"], "Lovely this time of year."),
  q("How many minutes are in two hours?", "120", ["100", "90", "150"], "And it goes quickly in good company."),
];
const SECRETS: Secret[] = [
  { thing: "Umbrella", banned: ["rain", "wet", "handle"], badly: "It's a tiny roof on a stick that you leave on the bus." },
  { thing: "Toaster", banned: ["bread", "toast", "hot"], badly: "You give it something soft, it gets angry, and it throws it back at you darker." },
  { thing: "Penguin", banned: ["bird", "ice", "swim"], badly: "A small waiter who falls over a lot and smells of fish." },
  { thing: "Alarm clock", banned: ["wake", "morning", "time"], badly: "You paid money for this, and every day you hit it." },
  { thing: "Snowman", banned: ["snow", "carrot", "cold"], badly: "A round man with no job who slowly becomes a puddle." },
  { thing: "Zebra", banned: ["horse", "stripes", "black"], badly: "It never took off its pyjamas and now it's outside." },
  { thing: "Football", banned: ["ball", "kick", "goal"], badly: "Twenty-two adults want it, and as soon as they get it they give it away." },
  { thing: "Elevator", banned: ["up", "floor", "stairs"], badly: "A small room where strangers stare at a door together." },
];
const TASKS = [
  "Show me the ugliest thing within reach. Hold it up like it won an award!",
  "Turn whatever's near you into a hat. Fashion is waiting!",
  "Freeze like you've just seen the price of butter. Hold it for the camera!",
  "Pose as a statue of yourself, a hundred years from now.",
  "Sell me the nearest object. Hold it up and give me your best shop-window smile!",
  "Show me your best film poster pose. You're the hero, and the building behind you is on fire.",
];
const m = (thing: string, ...clues: string[]): Mystery => ({ thing, clues });
const MYSTERIES = [
  m("Bicycle", "It can't stand up by itself.", "The first ones shook people half to pieces.", "It has a chain, but it isn't a prisoner.", "You sit on it and go nowhere unless you work.", "It has two wheels and a bell."),
  m("Moon", "It's always late to go home.", "Twelve people have walked on it.", "It pulls the sea about.", "It gets thinner and fatter every month.", "You see it at night, and it isn't a star."),
  m("Banana", "It arrives in its own packaging.", "It's green when it's young.", "People fall over it in cartoons.", "Monkeys get all the credit for it.", "It's long, yellow and curved."),
  m("Clock", "It has a face but never smiles.", "It has hands but can't clap.", "It never stops running, and it never leaves.", "Everybody looks at it on a Friday afternoon.", "It tells you the time."),
  m("Candle", "It gets shorter as it gets older.", "It cries when it works.", "A small breath can finish it.", "You see more of them every birthday.", "It's wax with a flame on top."),
  m("Elephant", "It's pregnant for nearly two years.", "It can't jump.", "It's said never to forget.", "It drinks through its nose, more or less.", "It's huge and grey with a trunk."),
];
const f = (question: string, answer: number, unit: string, aside: string): Figure => ({ question, answer, unit, aside });
const FIGURES = [
  f("How many bones are in an adult human body?", 206, "bones", "That's 206 more than I have."),
  f("How many keys are on a standard piano?", 88, "keys", "And most of us use about four."),
  f("In what year did people first walk on the Moon?", 1969, "", "And nobody brought a tripod."),
  f("How many squares are on a chessboard?", 64, "squares", "And not one of them comfortable."),
  f("In what year did the Titanic sink?", 1912, "", "Still the worst first trip in history."),
  f("How many minutes are in a day?", 1440, "minutes", "And you've spent a few of them here."),
  f("How many states does Nigeria have?", 36, "states", "Plus the capital territory."),
  f("How many kilometres is a marathon, to the nearest one?", 42, "kilometres", "Or one very long walk."),
];
const s = (product: string, pitch: string): Product => ({ product, pitch });
const PRODUCTS = [
  s("One left sock", "Lost the other one? Now you've lost nothing! One sock, half the washing, twice the mystery."),
  s("A chocolate teapot", "Tea AND pudding, in one glorious puddle. You'll never wash up again!"),
  s("An umbrella with holes in it", "Enjoy the rain, with a view! It's an umbrella for people who aren't afraid."),
  s("Second-hand chewing gum", "Someone else did the hard part. It's vintage, and it's already soft!"),
  s("A silent alarm clock", "It respects you. It won't say a word. You'll lose your job, but you'll be so rested!"),
  s("A bag of yesterday's air", "They don't make it any more! Limited edition, slightly breezy, no refunds."),
  s("A spoon with a hole in it", "Soup for hours! The only diet that comes in stainless steel."),
  s("Glow-in-the-dark sunglasses", "Wear them at night and see absolutely nothing, but be seen by everyone!"),
];
const mixed = <T>(list: T[]) => list.map((one) => [Math.random(), one] as const).sort(([a], [b]) => a - b).map(([, one]) => one);

export function understudyRound(kind: Kind, place: number, deck = deal()): RoundPlan {
  return {
    kind, title: TITLES[kind][place % 3]!, intro: `Round ${place + 1}! ${INTROS[kind]}`, questions: kind === "quiz" ? Array.from({ length: QUESTIONS }, () => deck.quiz.pop() ?? QUIZ[0]!) : [],
    secrets: kind === "badly" ? [deck.secrets.pop() ?? SECRETS[0]!, deck.secrets.pop() ?? SECRETS[1]!] : [],
    mysteries: kind === "clues" ? Array.from({ length: PAIR }, () => deck.mysteries.pop() ?? MYSTERIES[0]!) : [],
    figures: kind === "closest" ? Array.from({ length: PAIR }, () => deck.figures.pop() ?? FIGURES[0]!) : [],
    products: kind === "sell" ? Array.from({ length: PAIR }, () => deck.products.pop() ?? PRODUCTS[0]!) : [],
    task: kind === "dare" ? deck.tasks.pop() ?? TASKS[0]! : "",
  };
}
const twice = <T>(list: T[]) => [...mixed(list), ...mixed(list)];
/** Cards are taken from the end. A second pack is underneath, for the longest shows. */
export const deal = () => ({ quiz: twice(QUIZ), secrets: twice(SECRETS), tasks: mixed(TASKS), mysteries: twice(MYSTERIES), figures: twice(FIGURES), products: twice(PRODUCTS) });
export function understudyPlan(kinds: Kind[]): Plan { const deck = deal(); return { opening: OPENING, rounds: kinds.map((kind, place) => understudyRound(kind, place, deck)) }; }
const ABOUT: Record<Kind, string> = { quiz: "Three quick questions. Fast and right wins.", badly: "Explain something without its obvious words.", dare: "One silly task each, judged from a photo.", clues: "Five clues, from hard to easy.", sell: "Pitch a useless product in 30 seconds.", closest: "Guess the number. Nearest wins." };
export const understudyOutline = (game: Game, rounds: number, played = 0): Outline => ({ title: "The Big Game Show", hook: "Two players, a few rounds, one winner.", rounds: kindsOf(game, rounds, played).map((kind, i) => ({ kind, title: TITLES[kind][i % 3]!, about: ABOUT[kind] })) });
