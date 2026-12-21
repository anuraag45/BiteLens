# Gemini meal evaluation

## Final prompt, same four photos on both models

These are development photos from Wikimedia Commons. The labels were checked visually against the photos and source descriptions. The images were reused during tuning. This small sample cannot predict performance on unseen meals. Direct Node requests used the server sanitizer and recognition adapter with medium image resolution. Times include network, generation, validation and any retries. They exclude Android capture, upload to Vercel and Blob access.

| Photo | Visible components checked | 3.5 Flash-Lite | 3.1 Flash-Lite |
| --- | --- | ---: | ---: |
| [Thali](https://commons.wikimedia.org/wiki/File:Tradtional_Thali.jpg) | Rice, roti, papad | 3.670 s | timeout 18.008 s |
| [Idli](https://commons.wikimedia.org/wiki/File:Idli_Sambar.JPG) | Idli, coconut chutney, sambar | 1.635 s | timeout 18.013 s |
| [Palak paneer](https://commons.wikimedia.org/wiki/File:Palakpaneer_Rayagada_Odisha_0009.jpg) | Palak paneer, rice, raita | 2.105 s | 4.372 s |
| [Dal khichdi](https://commons.wikimedia.org/wiki/File:Dall_Khichdi.jpg) | Khichdi, pickle | 1.462 s | 2.778 s |

Gemini 3.5 returned validated results on 4/4, median 1.870 s and maximum 3.670 s. The 11 selected components were all mentioned, counting combined names such as Khichdi with Pickle. Counting only independent cards for each component gives 10/11 (91%) since the pickle was grouped. Gemini 3.1 returned 2/4 valid results. The other two timed out. Model choice reflects observed reliability, not a guarantee of future availability or a larger free allocation.

This measures selected component recall. It does not measure precision across every predicted side. The thali yielded 12 predictions and the identities of individual curries could not all be verified. The model also named palak paneer twice across separate servings. No measured portions, recipes, oil weights or lab values were available. No nutrition accuracy claim is possible. A representative labelled hostel and Gujarati dataset is still needed.

## Earlier development runs

The first compressed 3.5 pass returned valid results on 7/9 distinct photos. It found the main dish on all seven, including [dhokla](https://commons.wikimedia.org/wiki/File:Dhokla_on_Gujrart.jpg), [rajma](https://commons.wikimedia.org/wiki/File:Rajma_Masala_(32081557778).jpg), [chana masala](https://commons.wikimedia.org/wiki/File:Chana_masala.jpg), [vada pav](https://commons.wikimedia.org/wiki/File:Vada_Pav-Indian_street_food.JPG) and [dosa](https://commons.wikimedia.org/wiki/File:Dosa_at_Sri_Ganesha_Restauran,_Bangkok_(44570742744).jpg). Palak paneer and thali failed validation. The revised schema derives total weight from ingredients. The final prompt requests separate bowls and rejects a single generic thali response. The earlier five photos were not rerun on the final prompt.

Idli went from 174,104 to 96,632 base64 characters. Input tokens fell from 1,315 to 779 on the final prompt (41% reduction). The four final 3.5 inputs used 764–779 tokens and their outputs used 260–1,561 tokens. Free-tier project balances and retirement dates were not measured.
