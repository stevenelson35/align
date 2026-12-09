<?php
require __DIR__ . '/../../scripts/wordle/wordle-api.php';

$firstGuess = ['fields' => ['guessesJson' => json_encode([['word' => 'CRANE']])]];
$finished = ['fields' => [
    'guessesJson' => json_encode(array_fill(0, 6, ['word' => 'CRANE'])),
    'complete' => true,
]];
if (shouldSubmitGuess($firstGuess, 0) !== false) throw new RuntimeException('A lost response must not spend a second guess.');
if (shouldSubmitGuess($firstGuess, 1) !== true) throw new RuntimeException('The next row must accept a new guess.');
if (shouldSubmitGuess($finished, 5) !== false) throw new RuntimeException('Retrying the last row must return the finished board.');
if (shouldSubmitGuess($firstGuess, null) !== true) throw new RuntimeException('Older clients must remain compatible.');
echo "Wordle PHP retry checks passed.\n";
