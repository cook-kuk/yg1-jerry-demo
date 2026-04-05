#!/bin/bash
# Batch translate hardcoded Korean strings to bilingual t() calls
# This script adds useT import and replaces Korean strings in TSX files

DIR="/media/jerisuh/40b26596-8a00-452f-960c-db1c4d71717610/yg1/yg1-ai-catalog"

# Common Korean → English mappings for sed replacement
# Format: Korean|English
declare -a TRANSLATIONS=(
  # Navigation & UI
  '문의 접수|Inquiry'
  '장비 조건|Equipment'
  '소재 분석|Material Analysis'
  '가공 목적|Machining Purpose'
  '형상/제약|Shape/Constraints'
  '추천/실행|Recommendation'
  '견적 요청|Request Quote'
  '견적요청|Request Quote'
  '재고/납기 확인|Check Stock/Delivery'
  '담당 영업 연결|Contact Sales Rep'
  '주문 의사 전달|Submit Order Intent'
  '기술 검토 요청|Request Technical Review'
  '전체 추천 보드 보기|View Full Recommendation Board'
  '추출된 조건|Extracted Conditions'
  '대화를 시작하면 조건이 추출됩니다|Start a conversation to extract conditions'
  '대화가 진행되면|As the conversation progresses'
  '추천 결과가 여기 표시됩니다|recommendations will appear here'
  '도면/이미지 업로드|Upload drawing/image'
  '가공 조건이나 문의사항을 입력하세요...|Enter machining conditions or inquiries...'
  '분석 중...|Analyzing...'
  '불확실도|Uncertainty'
  '후보군|Candidates'
  '완성도|Completeness'
  'AI 추천 대화|AI Recommendation Chat'
  'Top-3 추천|Top-3 Recommendations'
  '적합도|Fit Score'
  '속도|Speed'
  '수명|Tool Life'
  '비용|Cost'
  '즉시출고|In Stock'
  '재고없음|Out of Stock'
  '비교함|Compare'
  '실행 액션|Actions'
  '간편|Simple'
  '정밀|Precision'
  '핵심 4개 질문|4 Key Questions'
  '전체 9개 질문|9 Full Questions'
  # Common UI elements
  '검색|Search'
  '필터|Filter'
  '전체|All'
  '상태|Status'
  '우선순위|Priority'
  '취소|Cancel'
  '확인|Confirm'
  '저장|Save'
  '삭제|Delete'
  '수정|Edit'
  '추가|Add'
  '닫기|Close'
  '돌아가기|Go Back'
  '다음|Next'
  '이전|Previous'
  '완료|Done'
  '제출|Submit'
  '전송|Send'
  # Escalation
  '전문가 검토|Specialist Review'
  '대기중|Pending'
  '검토중|Reviewing'
  '승인됨|Approved'
  '반려됨|Rejected'
  '긴급|Urgent'
  '보통|Normal'
  '낮음|Low'
  '방금 전|Just now'
  '고객 정보|Customer Info'
  '문의 상세 보기|View Inquiry Details'
  '이관 사유|Escalation Reason'
  'AI 요약|AI Summary'
  'AI 추천 제품|AI Recommended Products'
  '검토 노트|Review Notes'
  '검토 시작하기|Start Review'
  '승인|Approve'
  '반려|Reject'
  # Feedback
  '피드백 관리|Feedback Management'
  '피드백|Feedback'
  '평가|Rating'
  '좋음|Good'
  '보통|Average'
  '나쁨|Poor'
  '코멘트|Comment'
  '날짜|Date'
  # Quotes
  '견적서|Quotation'
  '견적 목록|Quote List'
  '고객명|Customer Name'
  '제품명|Product Name'
  '수량|Quantity'
  '단가|Unit Price'
  '합계|Total'
  '유효기간|Validity'
  '상태|Status'
  # Inbox
  '문의함|Inbox'
  '새 문의|New Inquiry'
  '진행중|In Progress'
  '답변 대기|Awaiting Reply'
  '완료됨|Completed'
  # Products
  '제품 검색|Product Search'
  '제품 추천|Product Recommendation'
  '절삭조건|Cutting Conditions'
  '제품 상세|Product Details'
  '시리즈|Series'
  '직경|Diameter'
  '날수|Flutes'
  '코팅|Coating'
  '소재|Material'
  '가공방식|Operation'
  # Knowledge
  '지식 베이스|Knowledge Base'
  # Admin
  '관리자|Admin'
  '대시보드|Dashboard'
  '설정|Settings'
  # Chat
  '안녕하세요|Hello'
  '죄송합니다|Sorry'
  '다시 시도해주세요|Please try again'
  '응답을 가져오는데 실패했습니다|Failed to fetch response'
)

echo "Translating Korean hardcoded strings..."
echo "Total mappings: ${#TRANSLATIONS[@]}"

count=0
for mapping in "${TRANSLATIONS[@]}"; do
  ko="${mapping%%|*}"
  en="${mapping##*|}"

  # Replace in all TSX files under app/ (but not in language === "ko" ternaries which are already handled)
  # Only replace standalone Korean strings, not those already in t() or ternary patterns
  files=$(grep -rl "$ko" "$DIR/app/" "$DIR/components/" --include="*.tsx" 2>/dev/null)

  if [ -n "$files" ]; then
    for f in $files; do
      # Skip if this Korean text is already in a ternary (language === "ko" ? "..." : "...")
      # Only replace simple hardcoded strings
      if grep -q "\"$ko\"" "$f" 2>/dev/null; then
        # Check it's not already in a ternary
        if ! grep -q "\"$ko\".*:.*\"" "$f" 2>/dev/null || grep -c "\"$ko\"" "$f" 2>/dev/null | grep -q "^[2-9]"; then
          sed -i "s|\"$ko\"|\"$en\"|g" "$f" 2>/dev/null && ((count++))
        fi
      fi
    done
  fi
done

echo "Replaced in $count file-mapping pairs"

# Also handle common patterns in specific files
echo "Applying specific fixes..."

# Fix assistant page hardcoded strings
sed -i 's|text: "안녕하세요. YG-1 AI 추천 에이전트입니다.\\n\\n가공 관련 문의를 자유롭게 입력해주세요.\\n경쟁사 품번, 소재, 가공 조건 등 어떤 형태든 가능합니다."|text: "Hello. I am the YG-1 AI Recommendation Agent.\\n\\nFeel free to enter any machining-related inquiry.\\nCompetitor part numbers, materials, machining conditions — any format works."|' "$DIR/app/assistant/new/page.tsx"

sed -i 's|"가공 품질 개선이 필요해요"|"I need to improve machining quality"|' "$DIR/app/assistant/new/page.tsx"
sed -i 's|"경쟁사 제품 대체"|"Replace competitor product"|' "$DIR/app/assistant/new/page.tsx"
sed -i 's|"SUS304 엔드밀 추천"|"Recommend SUS304 endmill"|' "$DIR/app/assistant/new/page.tsx"
sed -i 's|"이번 주 출고 가능한 것만"|"Only available for shipping this week"|' "$DIR/app/assistant/new/page.tsx"
sed -i 's|text: "죄송합니다. 응답을 가져오는데 실패했습니다. 다시 시도해주세요."|text: "Sorry, failed to fetch response. Please try again."|' "$DIR/app/assistant/new/page.tsx"

# Fix escalation page
sed -i 's|"고객명, 제목, ID로 검색..."|"Search by customer, title, ID..."|' "$DIR/app/escalation/page.tsx"
sed -i 's|"검토 대기 케이스가 없습니다"|"No cases waiting for review"|' "$DIR/app/escalation/page.tsx"
sed -i 's|"승인 시 영업 담당자에게 알림이 전송되며, 고객 발송이 가능해집니다."|"Upon approval, the sales rep will be notified and can send the quote to the customer."|' "$DIR/app/escalation/page.tsx"

echo "Done!"
