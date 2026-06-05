#!/bin/bash
for i in linux win mac-arm mac-x64
  do npm run dist:$i
done
