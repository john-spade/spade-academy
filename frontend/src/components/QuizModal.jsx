
import React, { useState } from 'react';
import { CheckCircle, XCircle } from 'lucide-react';
import '../styles/quizModal.css';

// Helper function to parse options from question text
const parseQuizOptions = (question) => {
    // Check for True/False pattern
    if (/true\s*(or|\/)\s*false/i.test(question)) {
        return {
            questionText: question.replace(/\n+$/, ''),
            options: [
                { key: 'True', label: 'True' },
                { key: 'False', label: 'False' }
            ],
            isMultipleChoice: true
        };
    }

    // Check for A, B, C format (e.g., "A. Option" or "A) Option" or just "A. ...")
    const optionRegex = /^([A-D])[.)]\s*(.+)$/gm;
    const matches = [...question.matchAll(optionRegex)];

    if (matches.length >= 2) {
        // Extract the question part (before the options)
        const firstOptionIndex = question.search(/^[A-D][.)]/m);
        const questionText = firstOptionIndex > 0
            ? question.substring(0, firstOptionIndex).trim().replace(/<br>/gi, ' ')
            : question.split('\n')[0].trim();

        const options = matches.map(match => ({
            key: match[1], // A, B, C, D
            label: `${match[1]}. ${match[2].trim()}`
        }));

        return {
            questionText,
            options,
            isMultipleChoice: true
        };
    }

    // No options found - return original question (fallback to text input)
    return {
        questionText: question,
        options: [],
        isMultipleChoice: false
    };
};

export const QuizModal = ({ isOpen, quizzes, onSubmit }) => {
    const [answers, setAnswers] = useState({});
    const [error, setError] = useState('');

    if (!isOpen || !quizzes || quizzes.length === 0) return null;

    const handleSubmit = (e) => {
        e.preventDefault();

        // Validate all answered
        if (Object.keys(answers).length < quizzes.length) {
            setError('Please answer all questions before submitting.');
            return;
        }

        // Format answers for API: [{quiz_id: 1, answer: 'A'}, ...]
        const formattedAnswers = Object.entries(answers).map(([quizId, answer]) => ({
            quiz_id: quizId,
            answer
        }));

        onSubmit(formattedAnswers);
        setAnswers({});
        setError('');
    };

    const handleOptionSelect = (quizId, optionKey) => {
        setAnswers({ ...answers, [quizId]: optionKey });
        setError(''); // Clear error when user selects
    };

    return (
        <div className="quiz-modal-overlay">
            <div className="quiz-modal">
                <div className="quiz-header">
                    <h3>Knowledge Check</h3>
                    <p>Select the correct answer to continue.</p>
                </div>

                <form onSubmit={handleSubmit} className="quiz-form">
                    {quizzes.map((quiz, index) => {
                        const parsed = parseQuizOptions(quiz.question);
                        const quizId = quiz.id || quiz.$id;

                        return (
                            <div key={quizId} className="quiz-item">
                                <p className="quiz-question">
                                    <span className="q-number">{index + 1}.</span>{' '}
                                    <span dangerouslySetInnerHTML={{
                                        __html: parsed.questionText.replace(/\n/g, '<br/>')
                                    }} />
                                </p>

                                {parsed.isMultipleChoice ? (
                                    <div className="quiz-options-group">
                                        {parsed.options.map((option) => (
                                            <label
                                                key={option.key}
                                                className={`quiz-option ${answers[quizId] === option.key ? 'selected' : ''}`}
                                            >
                                                <input
                                                    type="radio"
                                                    name={`quiz-${quizId}`}
                                                    value={option.key}
                                                    checked={answers[quizId] === option.key}
                                                    onChange={() => handleOptionSelect(quizId, option.key)}
                                                />
                                                <span className="option-indicator"></span>
                                                <span className="option-text">{option.label}</span>
                                            </label>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="quiz-input-group">
                                        <input
                                            type="text"
                                            placeholder="Type your answer here..."
                                            value={answers[quizId] || ''}
                                            onChange={(e) => setAnswers({ ...answers, [quizId]: e.target.value })}
                                            className="quiz-text-input"
                                        />
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {error && <div className="quiz-error">{error}</div>}

                    <button type="submit" className="quiz-submit-btn">
                        Submit Answer
                    </button>
                </form>
            </div>
        </div>
    );
};
