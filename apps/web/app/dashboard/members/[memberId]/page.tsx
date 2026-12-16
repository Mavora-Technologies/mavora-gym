import React from "react";
import MemberProfileClient from "./MemberProfileClient";

export function generateStaticParams() {
  return [{ memberId: "sample" }];
}

export default function MemberProfilePage() {
  return <MemberProfileClient />;
}