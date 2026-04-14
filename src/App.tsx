import React, { useState, useRef, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  BookOpen, 
  Camera, 
  Upload, 
  Loader2, 
  ChevronRight, 
  ChevronLeft, 
  RotateCcw, 
  CheckCircle2,
  Plus,
  Trash2,
  Volume2,
  Brain,
  GraduationCap,
  Mic,
  MicOff,
  History,
  Star,
  Check,
  X,
  Trophy,
  Settings2,
  Eye,
  EyeOff
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { processWords } from "@/lib/gemini";
import { WordInfo } from "@/types";
import { cn } from "@/lib/utils";

// Web Speech API types
interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
}

interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult: (event: SpeechRecognitionEvent) => void;
  onerror: (event: any) => void;
  onend: () => void;
}

declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

interface WordItemProps {
  key?: string;
  item: WordInfo;
  onToggleStatus: (id: string) => void;
  onDelete: (id: string) => void;
  onSpeak: (text: string) => void;
}

const WordItem = ({ item, onToggleStatus, onDelete, onSpeak }: WordItemProps) => {
  const [isRevealed, setIsRevealed] = useState(false);

  return (
    <Card className={cn(
      "group transition-all border-l-4 cursor-pointer hover:shadow-md",
      item.status === "mastered" ? "border-l-green-500 opacity-80" : "border-l-primary",
      !isRevealed && "bg-muted/10"
    )} onClick={() => setIsRevealed(!isRevealed)}>
      <CardContent className="p-5">
        <div className="flex justify-between items-start mb-3">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="text-xl font-bold text-primary">{item.word}</h3>
              <Button 
                variant="ghost" 
                size="icon" 
                className="h-7 w-7 rounded-full hover:bg-primary/10"
                onClick={(e) => {
                  e.stopPropagation();
                  onSpeak(item.word);
                }}
              >
                <Volume2 className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-sm text-muted-foreground font-mono">[{item.phonetic}]</p>
          </div>
          <div className="flex items-center gap-1">
            <Button 
              variant="ghost" 
              size="icon" 
              className={cn("h-8 w-8 rounded-full", item.status === "mastered" ? "text-green-500" : "text-muted-foreground")}
              onClick={(e) => {
                e.stopPropagation();
                onToggleStatus(item.id);
              }}
            >
              {item.status === "mastered" ? <CheckCircle2 className="w-5 h-5" /> : <Star className="w-5 h-5" />}
            </Button>
            <Button 
              variant="ghost" 
              size="icon" 
              className="h-8 w-8 rounded-full text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(item.id);
              }}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <AnimatePresence>
          {isRevealed ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <Separator className="my-3" />
              <p className="text-base font-medium mb-3">{item.translation}</p>
              <div className="bg-muted/40 p-3 rounded-lg space-y-1">
                <p className="text-xs text-muted-foreground italic">例句：</p>
                <p className="text-sm leading-snug">{item.exampleSentence}</p>
                <p className="text-xs text-muted-foreground">{item.chineseSentence}</p>
              </div>
            </motion.div>
          ) : (
            <div className="flex items-center justify-center py-2 text-muted-foreground/40">
              <Eye className="w-4 h-4 mr-2" />
              <span className="text-xs">点击查看释义与例句</span>
            </div>
          )}
        </AnimatePresence>
      </CardContent>
    </Card>
  );
};

export default function App() {
  const [inputText, setInputText] = useState("");
  const [allWords, setAllWords] = useState<WordInfo[]>(() => {
    const saved = localStorage.getItem("vocab-junior-words");
    return saved ? JSON.parse(saved) : [];
  });
  const [isLoading, setIsLoading] = useState(false);
  const [view, setView] = useState<"input" | "list" | "review" | "follow">("input");
  const [reviewMode, setReviewMode] = useState<"choice" | "fill" | "dictation">("choice");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [quizState, setQuizState] = useState<{
    score: number;
    answered: boolean;
    selectedOption: string | null;
    options: string[];
    userInput: string;
    isCorrect: boolean | null;
  }>({
    score: 0,
    answered: false,
    selectedOption: null,
    options: [],
    userInput: "",
    isCorrect: null
  });
  const [isRecording, setIsRecording] = useState(false);
  const [recordingResult, setRecordingResult] = useState<string>("");
  const [accent, setAccent] = useState<"en-US" | "en-GB">("en-US");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);

  // Persistence
  useEffect(() => {
    localStorage.setItem("vocab-junior-words", JSON.stringify(allWords));
  }, [allWords]);

  // Filtered words
  const unmasteredWords = useMemo(() => allWords.filter(w => w.status === "unmastered"), [allWords]);
  const masteredWords = useMemo(() => allWords.filter(w => w.status === "mastered"), [allWords]);

  const currentReviewList = useMemo(() => {
    if (view === "follow" || (view === "review" && unmasteredWords.length > 0)) {
      return unmasteredWords;
    }
    return allWords;
  }, [view, unmasteredWords, allWords]);

  const handleProcessText = async () => {
    if (!inputText.trim()) return;
    setIsLoading(true);
    try {
      const result = await processWords(inputText);
      setAllWords(prev => [...result, ...prev]);
      setView("list");
      toast.success(`成功解析 ${result.length} 个单词`);
    } catch (error) {
      console.error(error);
      toast.error("处理失败，请重试");
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target?.result as string;
      const data = base64.split(",")[1];
      setIsLoading(true);
      try {
        const result = await processWords({ mimeType: file.type, data });
        setAllWords(prev => [...result, ...prev]);
        setView("list");
        toast.success(`识别成功，添加了 ${result.length} 个单词`);
      } catch (error) {
        console.error(error);
        toast.error("图片识别失败，请重试");
      } finally {
        setIsLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const speak = (text: string) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  };

  const toggleStatus = (id: string) => {
    setAllWords(prev => prev.map(w => 
      w.id === id ? { ...w, status: w.status === "mastered" ? "unmastered" : "mastered" } : w
    ));
  };

  const deleteWord = (id: string) => {
    setAllWords(prev => prev.filter(w => w.id !== id));
    toast.info("已删除单词");
  };

  // Quiz Logic
  const startQuiz = (mode: "choice" | "fill" | "dictation") => {
    if (currentReviewList.length === 0) {
      toast.error("没有可复习的单词");
      return;
    }
    setReviewMode(mode);
    setCurrentIndex(0);
    setView("review");
    initQuizQuestion(0, mode);
  };

  const initQuizQuestion = (index: number, mode: string) => {
    const word = currentReviewList[index];
    let options: string[] = [];
    if (mode === "choice") {
      const otherTranslations = allWords
        .filter(w => w.id !== word.id)
        .map(w => w.translation)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
      options = [word.translation, ...otherTranslations].sort(() => Math.random() - 0.5);
    }
    setQuizState({
      score: quizState.score,
      answered: false,
      selectedOption: null,
      options,
      userInput: "",
      isCorrect: null
    });
  };

  const checkAnswer = (answer: string) => {
    const word = currentReviewList[currentIndex];
    let correct = false;
    if (reviewMode === "choice") {
      correct = answer === word.translation;
      setQuizState(prev => ({ ...prev, answered: true, selectedOption: answer, isCorrect: correct }));
    } else if (reviewMode === "fill" || reviewMode === "dictation") {
      correct = answer.toLowerCase().trim() === word.word.toLowerCase().trim();
      setQuizState(prev => ({ ...prev, answered: true, isCorrect: correct }));
    }

    if (correct) {
      setQuizState(prev => ({ ...prev, score: prev.score + 1 }));
      toast.success("回答正确！");
    } else {
      toast.error(`回答错误，正确答案是: ${reviewMode === "choice" ? word.translation : word.word}`);
    }
  };

  const nextQuestion = () => {
    if (currentIndex < currentReviewList.length - 1) {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      initQuizQuestion(nextIdx, reviewMode);
    } else {
      toast.success(`复习完成！得分: ${quizState.score}/${currentReviewList.length}`);
      setView("list");
    }
  };

  // Follow-along Logic
  const startFollow = () => {
    if (unmasteredWords.length === 0) {
      toast.error("没有未掌握的单词可以跟读");
      return;
    }
    setCurrentIndex(0);
    setView("follow");
    setRecordingResult("");
  };

  const initRecognition = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error("您的浏览器不支持语音识别");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const transcript = event.results[0][0].transcript;
      setRecordingResult(transcript);
      const target = unmasteredWords[currentIndex].word.toLowerCase();
      if (transcript.toLowerCase().includes(target)) {
        toast.success("发音很棒！");
      } else {
        toast.warning(`识别结果: ${transcript}，再试一次吧`);
      }
    };
    recognition.onend = () => setIsRecording(false);
    recognition.onerror = () => setIsRecording(false);
    recognitionRef.current = recognition;
  };

  const toggleRecording = () => {
    if (isRecording) {
      recognitionRef.current?.stop();
    } else {
      if (!recognitionRef.current) initRecognition();
      setRecordingResult("");
      recognitionRef.current?.start();
      setIsRecording(true);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground p-4 md:p-8 flex flex-col items-center font-sans">
      <Toaster position="top-center" />
      
      <header className="w-full max-w-5xl mb-8 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => setView("input")}>
          <div className="bg-primary p-2.5 rounded-2xl text-primary-foreground shadow-lg shadow-primary/20">
            <BookOpen className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight font-heading">VocabJunior</h1>
            <p className="text-sm text-muted-foreground">初中生单词学习助手</p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-muted/50 p-1 rounded-xl border">
          <Button 
            variant={view === "input" ? "secondary" : "ghost"} 
            size="sm" 
            onClick={() => setView("input")}
            className="rounded-lg"
          >
            <Plus className="w-4 h-4 mr-2" />
            添加
          </Button>
          <Button 
            variant={view === "list" ? "secondary" : "ghost"} 
            size="sm" 
            onClick={() => setView("list")}
            className="rounded-lg"
          >
            <History className="w-4 h-4 mr-2" />
            词库
          </Button>
          <div className="w-px h-4 bg-border mx-1" />
          <div className="flex items-center gap-2 px-2">
            <span className="text-xs font-medium">美式</span>
            <Switch 
              checked={accent === "en-GB"} 
              onCheckedChange={(checked) => setAccent(checked ? "en-GB" : "en-US")}
            />
            <span className="text-xs font-medium">英式</span>
          </div>
        </div>
      </header>

      <main className="w-full max-w-5xl flex-1 flex flex-col">
        <AnimatePresence mode="wait">
          {view === "input" && (
            <motion.div
              key="input"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <Card className="border-2 border-dashed border-primary/20 bg-card/50 hover:border-primary/40 transition-all group">
                  <CardContent className="pt-8 pb-8 flex flex-col items-center justify-center text-center space-y-6">
                    <div className="bg-primary/10 p-6 rounded-full text-primary group-hover:scale-110 transition-transform">
                      <Camera className="w-10 h-10" />
                    </div>
                    <div>
                      <h3 className="font-bold text-xl font-heading">拍照识别</h3>
                      <p className="text-sm text-muted-foreground mt-2 max-w-[200px]">
                        拍摄课本或试卷上的单词表，AI 自动提取并翻译
                      </p>
                    </div>
                    <Button onClick={() => fileInputRef.current?.click()} className="rounded-full px-8">
                      选择图片
                    </Button>
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      onChange={handleFileUpload} 
                      accept="image/*" 
                      className="hidden" 
                    />
                  </CardContent>
                </Card>

                <Card className="bg-card shadow-xl border-none">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Plus className="w-5 h-5 text-primary" />
                      手动输入
                    </CardTitle>
                    <CardDescription>输入单词，多个单词用逗号或换行分隔</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Textarea
                      placeholder="例如：adventure, brilliant, challenge..."
                      className="min-h-[180px] text-lg resize-none focus-visible:ring-primary/30"
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                    />
                    <Button 
                      className="w-full h-12 text-lg font-bold rounded-xl" 
                      onClick={handleProcessText}
                      disabled={isLoading || !inputText.trim()}
                    >
                      {isLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin mr-2" />
                      ) : (
                        "开始智能解析"
                      )}
                    </Button>
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {[
                  { title: "分类管理", desc: "区分已掌握和未掌握", icon: Star, color: "text-yellow-500" },
                  { title: "多种复习", desc: "选择、填空、听写模式", icon: Brain, color: "text-purple-500" },
                  { title: "跟读纠音", desc: "标准发音，实时反馈", icon: Mic, color: "text-blue-500" },
                  { title: "全量复习", desc: "巩固所有已学内容", icon: GraduationCap, color: "text-green-500" },
                ].map((item, i) => (
                  <Card key={i} className="bg-muted/30 border-none hover:bg-muted/50 transition-colors">
                    <CardHeader className="p-4">
                      <item.icon className={cn("w-6 h-6 mb-2", item.color)} />
                      <CardTitle className="text-sm font-bold">{item.title}</CardTitle>
                      <CardDescription className="text-xs">{item.desc}</CardDescription>
                    </CardHeader>
                  </Card>
                ))}
              </div>
            </motion.div>
          )}

          {view === "list" && (
            <motion.div
              key="list"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-6"
            >
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-2xl font-bold font-heading flex items-center gap-3">
                    我的词库
                    <Badge variant="secondary" className="rounded-full px-3">
                      {allWords.length}
                    </Badge>
                  </h2>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Star className="w-3 h-3 text-yellow-500 fill-yellow-500" />
                      未掌握: {unmasteredWords.length}
                    </span>
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-green-500" />
                      已掌握: {masteredWords.length}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={startFollow} className="rounded-full">
                    <Mic className="w-4 h-4 mr-2" />
                    跟读模式
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => startQuiz("choice")} className="rounded-full">
                    <Brain className="w-4 h-4 mr-2" />
                    智能复习
                  </Button>
                  <Button size="sm" onClick={() => setView("input")} className="rounded-full">
                    <Plus className="w-4 h-4 mr-2" />
                    添加单词
                  </Button>
                </div>
              </div>

              <Tabs defaultValue="all" className="w-full">
                <TabsList className="grid w-full max-w-md grid-cols-3 rounded-xl">
                  <TabsTrigger value="all" className="rounded-lg">全部</TabsTrigger>
                  <TabsTrigger value="unmastered" className="rounded-lg">未掌握</TabsTrigger>
                  <TabsTrigger value="mastered" className="rounded-lg">已掌握</TabsTrigger>
                </TabsList>

                {["all", "unmastered", "mastered"].map((tab) => (
                  <TabsContent key={tab} value={tab} className="mt-6">
                    <ScrollArea className="h-[calc(100vh-320px)] pr-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {(tab === "all" ? allWords : tab === "unmastered" ? unmasteredWords : masteredWords).map((item) => (
                          <WordItem 
                            key={item.id} 
                            item={item} 
                            onToggleStatus={toggleStatus} 
                            onDelete={deleteWord} 
                            onSpeak={speak} 
                          />
                        ))}
                      </div>
                    </ScrollArea>
                  </TabsContent>
                ))}
              </Tabs>
            </motion.div>
          )}

          {view === "review" && (
            <motion.div
              key="review"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="flex flex-col items-center max-w-2xl mx-auto w-full space-y-8"
            >
              <div className="w-full space-y-2">
                <div className="flex justify-between text-sm font-medium">
                  <span>进度: {currentIndex + 1} / {currentReviewList.length}</span>
                  <span>得分: {quizState.score}</span>
                </div>
                <Progress value={((currentIndex + 1) / currentReviewList.length) * 100} className="h-2" />
              </div>

              <Card className="w-full shadow-2xl border-none overflow-hidden">
                <CardHeader className="bg-primary/5 border-b pb-6">
                  <div className="flex justify-between items-center mb-4">
                    <Badge variant="outline" className="rounded-full">
                      {reviewMode === "choice" ? "选择题" : reviewMode === "fill" ? "填空题" : "听写题"}
                    </Badge>
                    <Button variant="ghost" size="sm" onClick={() => setView("list")}>退出</Button>
                  </div>
                  
                  {reviewMode === "choice" && (
                    <div className="text-center py-4">
                      <h3 className="text-4xl font-bold text-primary mb-2">{currentReviewList[currentIndex].word}</h3>
                      <p className="text-muted-foreground font-mono">[{currentReviewList[currentIndex].phonetic}]</p>
                      <Button variant="ghost" size="icon" className="mt-2" onClick={() => speak(currentReviewList[currentIndex].word)}>
                        <Volume2 className="w-5 h-5" />
                      </Button>
                    </div>
                  )}

                  {reviewMode === "fill" && (
                    <div className="space-y-4 text-center py-4">
                      <p className="text-xl leading-relaxed">
                        {currentReviewList[currentIndex].exampleSentence.replace(
                          new RegExp(currentReviewList[currentIndex].word, "gi"),
                          "_____"
                        )}
                      </p>
                      <p className="text-muted-foreground">{currentReviewList[currentIndex].chineseSentence}</p>
                    </div>
                  )}

                  {reviewMode === "dictation" && (
                    <div className="text-center py-8">
                      <div className="bg-primary/10 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4 cursor-pointer hover:bg-primary/20 transition-colors"
                           onClick={() => speak(currentReviewList[currentIndex].word)}>
                        <Volume2 className="w-10 h-10 text-primary" />
                      </div>
                      <p className="text-muted-foreground">点击图标重新朗读</p>
                    </div>
                  )}
                </CardHeader>

                <CardContent className="pt-8 pb-8">
                  {reviewMode === "choice" && (
                    <div className="grid grid-cols-1 gap-3">
                      {quizState.options.map((option, i) => (
                        <Button
                          key={i}
                          variant={quizState.selectedOption === option ? (quizState.isCorrect ? "default" : "destructive") : "outline"}
                          className={cn(
                            "h-14 text-lg justify-start px-6 rounded-xl border-2",
                            quizState.answered && option === currentReviewList[currentIndex].translation && "border-green-500 bg-green-500/10 text-green-700"
                          )}
                          disabled={quizState.answered}
                          onClick={() => checkAnswer(option)}
                        >
                          <span className="mr-4 opacity-50">{String.fromCharCode(65 + i)}.</span>
                          {option}
                        </Button>
                      ))}
                    </div>
                  )}

                  {(reviewMode === "fill" || reviewMode === "dictation") && (
                    <div className="space-y-6">
                      <div className="relative">
                        <input
                          type="text"
                          className={cn(
                            "w-full h-16 text-2xl text-center font-bold bg-muted/30 rounded-2xl border-2 focus:outline-none transition-all",
                            quizState.answered ? (quizState.isCorrect ? "border-green-500 bg-green-50" : "border-destructive bg-red-50") : "border-transparent focus:border-primary"
                          )}
                          placeholder="输入单词..."
                          value={quizState.userInput}
                          onChange={(e) => setQuizState(prev => ({ ...prev, userInput: e.target.value }))}
                          onKeyDown={(e) => e.key === "Enter" && !quizState.answered && checkAnswer(quizState.userInput)}
                          disabled={quizState.answered}
                          autoFocus
                        />
                        {quizState.answered && (
                          <div className="absolute right-4 top-1/2 -translate-y-1/2">
                            {quizState.isCorrect ? <Check className="text-green-500 w-8 h-8" /> : <X className="text-destructive w-8 h-8" />}
                          </div>
                        )}
                      </div>
                      {!quizState.answered && (
                        <Button className="w-full h-12 text-lg font-bold rounded-xl" onClick={() => checkAnswer(quizState.userInput)}>
                          提交答案
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>

                <CardFooter className="bg-muted/20 p-6 flex justify-between items-center">
                  <div className="text-sm">
                    {quizState.answered && !quizState.isCorrect && (
                      <span className="text-destructive font-bold">正确答案: {currentReviewList[currentIndex].word}</span>
                    )}
                  </div>
                  {quizState.answered && (
                    <Button onClick={nextQuestion} className="rounded-full px-8">
                      {currentIndex === currentReviewList.length - 1 ? "完成复习" : "下一题"}
                      <ChevronRight className="w-4 h-4 ml-2" />
                    </Button>
                  )}
                </CardFooter>
              </Card>

              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => startQuiz("choice")} className={cn(reviewMode === "choice" && "bg-muted")}>选择</Button>
                <Button variant="ghost" size="sm" onClick={() => startQuiz("fill")} className={cn(reviewMode === "fill" && "bg-muted")}>填空</Button>
                <Button variant="ghost" size="sm" onClick={() => startQuiz("dictation")} className={cn(reviewMode === "dictation" && "bg-muted")}>听写</Button>
              </div>
            </motion.div>
          )}

          {view === "follow" && (
            <motion.div
              key="follow"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="flex flex-col items-center max-w-2xl mx-auto w-full space-y-8"
            >
              <div className="w-full text-center space-y-2">
                <h2 className="text-3xl font-bold font-heading">跟读纠音</h2>
                <p className="text-muted-foreground">听标准发音，然后尝试模仿</p>
              </div>

              <Card className="w-full shadow-2xl border-none p-10 flex flex-col items-center space-y-8">
                <div className="text-center space-y-4">
                  <h3 className="text-6xl font-bold text-primary">{unmasteredWords[currentIndex].word}</h3>
                  <p className="text-2xl text-muted-foreground font-mono">[{unmasteredWords[currentIndex].phonetic}]</p>
                  <p className="text-xl">{unmasteredWords[currentIndex].translation}</p>
                </div>

                <div className="flex items-center gap-8">
                  <div className="flex flex-col items-center gap-2">
                    <Button 
                      variant="outline" 
                      size="icon" 
                      className="h-16 w-16 rounded-full border-2 hover:bg-primary/10"
                      onClick={() => speak(unmasteredWords[currentIndex].word)}
                    >
                      <Volume2 className="w-8 h-8 text-primary" />
                    </Button>
                    <span className="text-xs font-medium">听发音</span>
                  </div>

                  <div className="flex flex-col items-center gap-2">
                    <Button 
                      variant={isRecording ? "destructive" : "default"} 
                      size="icon" 
                      className={cn(
                        "h-24 w-24 rounded-full shadow-xl transition-all",
                        isRecording && "animate-pulse scale-110"
                      )}
                      onClick={toggleRecording}
                    >
                      {isRecording ? <MicOff className="w-10 h-10" /> : <Mic className="w-10 h-10" />}
                    </Button>
                    <span className="text-sm font-bold">{isRecording ? "正在录音..." : "点击跟读"}</span>
                  </div>
                </div>

                {recordingResult && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="bg-muted/50 p-4 rounded-2xl w-full text-center"
                  >
                    <p className="text-sm text-muted-foreground mb-1">我听到的结果：</p>
                    <p className="text-2xl font-bold italic">"{recordingResult}"</p>
                  </motion.div>
                )}

                <div className="flex items-center gap-4 w-full pt-4">
                  <Button 
                    variant="ghost" 
                    className="flex-1"
                    disabled={currentIndex === 0}
                    onClick={() => {
                      setCurrentIndex(currentIndex - 1);
                      setRecordingResult("");
                    }}
                  >
                    上一个
                  </Button>
                  <Button 
                    variant="ghost" 
                    className="flex-1"
                    onClick={() => setView("list")}
                  >
                    结束跟读
                  </Button>
                  <Button 
                    variant="secondary" 
                    className="flex-1"
                    disabled={currentIndex === unmasteredWords.length - 1}
                    onClick={() => {
                      setCurrentIndex(currentIndex + 1);
                      setRecordingResult("");
                    }}
                  >
                    下一个
                  </Button>
                </div>
              </Card>

              <div className="w-full space-y-2">
                <Progress value={((currentIndex + 1) / unmasteredWords.length) * 100} className="h-2" />
                <p className="text-center text-sm text-muted-foreground">进度: {currentIndex + 1} / {unmasteredWords.length}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <footer className="w-full max-w-5xl mt-12 py-8 border-t flex flex-col md:flex-row items-center justify-between gap-4 text-sm text-muted-foreground">
        <p>© 2026 VocabJunior - 你的英语学习好伙伴</p>
        <div className="flex items-center gap-6">
          <span className="flex items-center gap-1"><Trophy className="w-4 h-4 text-yellow-500" /> 坚持就是胜利</span>
          <span className="flex items-center gap-1"><Settings2 className="w-4 h-4" /> 个性化学习</span>
        </div>
      </footer>
    </div>
  );
}
